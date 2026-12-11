"use client";

import { MessagesSquareIcon } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { ConversationChat } from "@/widgets/conversation-chat";
import { ConversationListView, useConversationList } from "@/widgets/conversation-list";

import { ChatBar } from "./chat-bar";
import { ChatDetails } from "./chat-details";

/**
 * The full-screen chat. Across the top, a wide bar of everyone you're talking
 * with. With a chat open: its files, people and project on the left (from
 * `lg`), the conversation filling the rest, with typing and online shown in
 * it. With none open: the list, with previews. On a phone, one thing at a time.
 */
export function ConversationsScreen({ myAccountId, open }: { myAccountId: number; open: string | null }) {
  const state = useConversationList(myAccountId, open);
  const conversations = state.status === "ready" ? state.conversations : [];

  return (
    <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1">
      <div className={cn(open && "hidden md:block")}>
        <ChatBar conversations={conversations} myAccountId={myAccountId} activeId={open} />
      </div>
      <div className="grid items-start gap-6 md:grid-cols-[18rem_minmax(0,1fr)] lg:min-h-0 lg:flex-1 lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:items-stretch">
        <section
          aria-label={open ? "About this chat" : "Your conversations"}
          className={cn("min-w-0 space-y-4 lg:min-h-0 lg:overflow-y-auto", open && "hidden md:block")}
        >
          {open ? (
            <ChatDetails key={open} conversationId={open} myAccountId={myAccountId} />
          ) : (
            <ConversationListView state={state} myAccountId={myAccountId} activeId={open} />
          )}
        </section>

        <section aria-label="Open conversation" className={cn("min-w-0 lg:min-h-0", !open && "hidden md:block")}>
          {open ? (
            <ConversationChat key={open} conversationId={open} myAccountId={myAccountId} size="fill" />
          ) : (
            <div className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground lg:h-full">
              <MessagesSquareIcon className="size-6" aria-hidden />
              <p>Select a conversation to read and reply.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
