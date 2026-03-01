"use client";

import { SignedIn, SignedOut, SignInButton, UserButton } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useEffect, useState, useRef } from "react";
import { Id } from "@/convex/_generated/dataModel";

// Helper function to format timestamps exactly as requested
function formatMessageTime(creationTime: number) {
  const date = new Date(creationTime);
  const now = new Date();

  const isToday = date.toDateString() === now.toDateString();
  const isSameYear = date.getFullYear() === now.getFullYear();

  const timeString = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  if (isToday) return timeString;
  if (isSameYear) return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeString}`;
  return `${date.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })}, ${timeString}`;
}

export default function Home() {
  const storeUser = useMutation(api.users.store);
  const createOrGetConversation = useMutation(api.conversations.createOrGet);
  const sendMessage = useMutation(api.messages.send);
  const markOnline = useMutation(api.users.markOnline);

  // NEW: Mark all read mutation (this was missing!)
  const markAllRead = useMutation(api.messages.markAllRead);

  // Typing mutations & queries
  const setTyping = useMutation(api.typing.setTyping);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedConversationId, setSelectedConversationId] = useState<Id<"conversations"> | null>(null);
  const [newMessage, setNewMessage] = useState("");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [selectedUser, setSelectedUser] = useState<any>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  const users = useQuery(api.users.getUsers, { searchTerm });
  const currentUser = useQuery(api.users.getMe);
  const messages = useQuery(api.messages.list, { conversationId: selectedConversationId || undefined });

  // Fetch who is typing
  const typingUsers = useQuery(api.typing.getTyping, { conversationId: selectedConversationId || undefined });
  // Filter out ourselves so we don't see "You are typing..."
  const otherTypingUsers = typingUsers?.filter(u => u._id !== currentUser?._id);

  useEffect(() => {
    storeUser().catch(() => { });
  }, [storeUser]);

  useEffect(() => {
    markOnline().catch(() => { });
    const interval = setInterval(() => {
      markOnline().catch(() => { });
      setCurrentTime(Date.now());
    }, 30000);
    return () => clearInterval(interval);
  }, [markOnline]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // NEW: Clear unread badges when a chat is open (this was missing!)
  useEffect(() => {
    if (selectedConversationId && messages && messages.length > 0) {
      markAllRead({ conversationId: selectedConversationId }).catch(() => { });
    }
  }, [messages, selectedConversationId, markAllRead]);

  // Handle input changes and trigger the typing indicator
  const handleTyping = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewMessage(e.target.value);
    if (!selectedConversationId) return;

    // Tell the DB we are typing
    setTyping({ conversationId: selectedConversationId, isTyping: true });

    // Clear previous timeout
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    // Set a timer to stop typing after 2 seconds of inactivity
    typingTimeoutRef.current = setTimeout(() => {
      setTyping({ conversationId: selectedConversationId, isTyping: false });
    }, 2000);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedConversationId) return;

    await sendMessage({ conversationId: selectedConversationId, content: newMessage.trim() });
    setNewMessage("");

    // Clear typing status immediately upon sending
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    await setTyping({ conversationId: selectedConversationId, isTyping: false });
  };

  return (
    <main className="flex min-h-screen bg-zinc-950 text-white font-sans">

      <SignedOut>
        <div className="flex flex-col items-center justify-center w-full h-screen">
          <h1 className="text-4xl font-bold mb-8">Tars Chat App</h1>
          <div className="bg-blue-600 hover:bg-blue-700 transition-colors font-bold py-2 px-4 rounded">
            <SignInButton mode="modal" />
          </div>
        </div>
      </SignedOut>

      <SignedIn>
        {/* SIDEBAR */}
        <div className={`w-full md:w-80 border-r border-zinc-800 bg-zinc-900 flex-col h-screen ${selectedConversationId ? 'hidden md:flex' : 'flex'}`}>
          <div className="p-4 border-b border-zinc-800 flex justify-between items-center">
            <UserButton afterSignOutUrl="/" />
            <h2 className="text-lg font-semibold">Chats</h2>
          </div>

          <div className="p-4">
            <input
              type="text"
              placeholder="Search users..."
              className="w-full bg-zinc-800 text-white px-4 py-2 rounded-md outline-none focus:ring-2 focus:ring-blue-500"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="flex-1 overflow-y-auto">
            {users === undefined ? (
              <p className="p-4 text-zinc-400 text-sm text-center">Loading users...</p>
            ) : users.length === 0 ? (
              <p className="p-4 text-zinc-400 text-sm text-center">No users found.</p>
            ) : (
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              users.map((user: any) => (
                <div
                  key={user._id}
                  className={`flex items-center gap-3 p-4 hover:bg-zinc-800 cursor-pointer transition-colors ${selectedUser?._id === user._id ? 'bg-zinc-800' : ''}`}
                  onClick={async () => {
                    const convId = await createOrGetConversation({ participantId: user._id });
                    setSelectedConversationId(convId);
                    setSelectedUser(user);
                  }}
                >
                  <div className="relative shrink-0">
                    {user.imageUrl ? (
                      <img src={user.imageUrl} alt={user.name!} className="w-12 h-12 rounded-full object-cover" />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-blue-600 flex items-center justify-center">{user.name?.[0]}</div>
                    )}
                    {user.lastSeen && (currentTime - user.lastSeen < 60000) && (
                      <div className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-green-500 border-2 border-zinc-900 rounded-full"></div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col">
                    <span className="font-medium truncate">{user.name}</span>
                    {user.lastMessage && (
                      <span className={`text-sm truncate ${user.unreadCount > 0 ? "text-white font-medium" : "text-zinc-400"}`}>
                        {user.lastMessage.senderId === currentUser?._id ? "You: " : ""}{user.lastMessage.content}
                      </span>
                    )}
                  </div>

                  {user.unreadCount > 0 && (
                    <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold shrink-0">
                      {user.unreadCount}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* MAIN CHAT AREA */}
        <div className={`flex-1 flex-col bg-zinc-950 h-screen relative ${!selectedConversationId ? 'hidden md:flex' : 'flex'}`}>
          {!selectedConversationId ? (
            <div className="flex-1 flex items-center justify-center text-zinc-500 text-lg">
              Select a user to start chatting
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="p-4 border-b border-zinc-800 bg-zinc-900 flex items-center gap-3 z-10">
                <button
                  onClick={() => setSelectedConversationId(null)}
                  className="md:hidden p-2 -ml-2 text-zinc-400 hover:text-white transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-6 h-6">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
                  </svg>
                </button>

                <div className="flex flex-col">
                  <span className="font-bold text-lg">{selectedUser?.name}</span>
                  <span className="text-sm text-zinc-400">
                    {selectedUser?.lastSeen && (currentTime - selectedUser.lastSeen < 60000)
                      ? <span className="text-green-500 font-medium">Online</span>
                      : selectedUser?.lastSeen
                        ? `Last seen ${formatMessageTime(selectedUser.lastSeen)}`
                        : "Offline"}
                  </span>
                </div>
              </div>

              {/* Message History */}
              <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
                {messages?.length === 0 && (
                  <div className="text-center text-zinc-500 mt-10">No messages yet. Say hi!</div>
                )}
                {messages?.map((msg) => {
                  const isMe = msg.senderId === currentUser?._id;
                  return (
                    <div key={msg._id} className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}>
                      <div className={`max-w-xs md:max-w-md p-3 rounded-lg ${isMe ? "bg-blue-600 text-white" : "bg-zinc-800 text-white"}`}>
                        {msg.content}
                      </div>

                      <div className="flex items-center gap-1 mt-1 mx-1">
                        <span className="text-xs text-zinc-500">
                          {formatMessageTime(msg._creationTime)}
                        </span>
                        {isMe && (
                          <span className={`text-xs ${msg.isRead ? "text-blue-500 font-bold" : "text-zinc-500"}`}>
                            {msg.isRead ? "✓✓" : "✓"}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Typing Indicator UI */}
              <div className="px-4 pb-2 min-h-[24px]">
                {otherTypingUsers && otherTypingUsers.length > 0 && (
                  <span className="text-sm text-zinc-400 italic">
                    {otherTypingUsers.map(u => u.name).join(", ")} is typing...
                  </span>
                )}
              </div>

              {/* Message Input Form */}
              <div className="p-4 border-t border-zinc-800 bg-zinc-900">
                <form onSubmit={handleSendMessage} className="flex gap-2">
                  <input
                    type="text"
                    value={newMessage}
                    onChange={handleTyping}
                    placeholder="Type a message..."
                    className="flex-1 bg-zinc-800 text-white px-4 py-2 rounded-full outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={!newMessage.trim()}
                    className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:hover:bg-blue-600 text-white font-bold py-2 px-6 rounded-full transition-colors"
                  >
                    Send
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </SignedIn>

    </main>
  );
}