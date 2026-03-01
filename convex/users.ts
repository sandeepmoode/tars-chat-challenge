import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

// 1. Store user mutation
export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    
    // FIXED: Silently return instead of throwing an error if auth is loading
    if (!identity) return; 

    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (user !== null) {
      if (user.name !== identity.name || user.imageUrl !== identity.pictureUrl) {
        await ctx.db.patch(user._id, { name: identity.name, imageUrl: identity.pictureUrl });
      }
      return user._id;
    }

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      email: identity.email!,
      name: identity.name,
      imageUrl: identity.pictureUrl,
    });
  },
});

// 2. Query to get all users, along with unread badges and message previews
export const getUsers = query({
  args: { searchTerm: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];

    const currentUser = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (!currentUser) return [];

    let users = await ctx.db.query("users").collect();
    users = users.filter((user) => user.clerkId !== identity.subject);

    if (args.searchTerm) {
      const search = args.searchTerm.toLowerCase();
      users = users.filter((user) => user.name?.toLowerCase().includes(search));
    }

    // Fetch latest message and unread count for each user
    const usersWithDetails = await Promise.all(
      users.map(async (user) => {
        const conversations = await ctx.db.query("conversations").collect();
        const conversation = conversations.find((c) =>
          c.participantIds.includes(currentUser._id) && 
          c.participantIds.includes(user._id) && 
          c.participantIds.length === 2
        );

        let unreadCount = 0;
        let lastMessage = null;

        if (conversation) {
          const messages = await ctx.db
            .query("messages")
            .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
            .collect();

          if (messages.length > 0) {
            lastMessage = messages[messages.length - 1];
            unreadCount = messages.filter((m) => m.senderId === user._id && !m.isRead).length;
          }
        }
        return { ...user, lastMessage, unreadCount };
      })
    );

    // Sort by recent activity
    return usersWithDetails.sort((a, b) => {
      const timeA = a.lastMessage?._creationTime || 0;
      const timeB = b.lastMessage?._creationTime || 0;
      return timeB - timeA;
    });
  },
});

// 3. Get currently logged-in user
export const getMe = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    return await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
  },
});

// 4. Ping to keep the user marked as online
export const markOnline = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return;

    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (user) {
      // Update their lastSeen to the current exact moment
      await ctx.db.patch(user._id, { lastSeen: Date.now() });
    }
  },
});