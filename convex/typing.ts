import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

// Tell the database if we are typing or not
export const setTyping = mutation({
  args: {
    conversationId: v.id("conversations"),
    isTyping: v.boolean(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return;

    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (!user) return;

    // Check if we already have a typing record for this user in this chat
    const existing = await ctx.db
      .query("typingIndicators")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .filter((q) => q.eq(q.field("userId"), user._id))
      .unique();

    if (existing) {
      // Update existing record
      await ctx.db.patch(existing._id, { isTyping: args.isTyping });
    } else {
      // Create new record
      await ctx.db.insert("typingIndicators", {
        conversationId: args.conversationId,
        userId: user._id,
        isTyping: args.isTyping,
      });
    }
  },
});

// Get a list of users who are currently typing in this chat
export const getTyping = query({
  args: { conversationId: v.optional(v.id("conversations")) },
  handler: async (ctx, args) => {
    if (!args.conversationId) return [];

    const typingRecords = await ctx.db
      .query("typingIndicators")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId!))
      .filter((q) => q.eq(q.field("isTyping"), true))
      .collect();

    // Fetch the actual user details for anyone who is typing
    const typingUsers = [];
    for (const record of typingRecords) {
      const user = await ctx.db.get(record.userId);
      if (user) typingUsers.push(user);
    }
    return typingUsers;
  },
});