import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

// Function to send a message
export const send = mutation({
  args: {
    conversationId: v.id("conversations"),
    content: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthorized");

    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (!user) throw new Error("User not found");

    // Insert the new message into the database
    await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      senderId: user._id,
      content: args.content,
    });
  },
});

// Function to fetch messages for a specific chat
// Function to fetch messages for a specific chat
export const list = query({
  args: { conversationId: v.optional(v.id("conversations")) },
  handler: async (ctx, args) => {
    if (!args.conversationId) return [];
    
    // Fetch all messages matching the conversation ID
    return await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId!))
      .collect();
  },
});




// NEW: Function to mark all messages in a chat as read
export const markAllRead = mutation({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return;

    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (!user) return;

    // Find all unread messages in this chat
    const unreadMessages = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .filter((q) => q.eq(q.field("isRead"), false))
      .collect();

    // Mark them as read ONLY if we didn't send them ourselves
    for (const msg of unreadMessages) {
      if (msg.senderId !== user._id) {
        await ctx.db.patch(msg._id, { isRead: true });
      }
    }
  },
});