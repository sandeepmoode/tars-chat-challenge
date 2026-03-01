import { mutation } from "./_generated/server";
import { v } from "convex/values";

export const createOrGet = mutation({
  args: {
    participantId: v.id("users"), // The ID of the user you clicked on
  },
  handler: async (ctx, args) => {
    // 1. Get the logged-in user
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthorized");

    const currentUser = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (!currentUser) throw new Error("Current user not found");

    // 2. Check if a conversation already exists between these two users
    const existingConversations = await ctx.db.query("conversations").collect();
    const conversation = existingConversations.find((c) => 
      c.participantIds.includes(currentUser._id) && 
      c.participantIds.includes(args.participantId) &&
      c.participantIds.length === 2
    );

    // 3. If it exists, return its ID
    if (conversation) {
      return conversation._id;
    }

    // 4. If it doesn't exist, create a new one!
    const newConversationId = await ctx.db.insert("conversations", {
      participantIds: [currentUser._id, args.participantId],
    });

    return newConversationId;
  },
});
