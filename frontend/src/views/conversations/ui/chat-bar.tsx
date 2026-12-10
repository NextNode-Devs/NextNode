"use client";

import { UsersRoundIcon } from "lucide-react";
import Link from "next/link";

import { isGroupChat, otherParticipant, SUBJECT_LABEL, type Conversation } from "@/entities/conversation";
import { cn } from "@/shared/lib/utils";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";

/**
 * The wide bar across the top of the full-screen chat: everyone you're
 * talking with (clients, developers, and your team chats), most recent first,
 * one click to switch. Red counts are unread messages.
 */
export function ChatBar({
  conversations,
  myAccountId,
  activeId,
}: {
  conversations: Conversation[];
  myAccountId: number;
  activeId: string | null;
}) {
  if (conversations.length === 0) return null;
  return (
    <nav aria-label="Switch chat" className="-mx-1 overflow-x-auto px-1 pb-1">
      <ul className="flex gap-2">
        {conversations.map((conversation) => {
          const group = isGroupChat(conversation);
          const name = group ? "Team chat" : otherParticipant(conversation, myAccountId).display_name;
          const active = conversation.id === activeId;
          const unread = active ? 0 : conversation.unread_count;
          return (
            <li key={conversation.id} className="shrink-0">
              <Link
                href={`/conversations/${conversation.id}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex w-52 items-center gap-2.5 rounded-xl border px-3 py-2 transition-colors hover:bg-muted",
                  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  "aria-[current=page]:border-primary aria-[current=page]:bg-primary/5",
                )}
              >
                <span
                  aria-hidden
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold"
                >
                  {group ? <UsersRoundIcon className="size-4" /> : initials(name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm", unread ? "font-semibold" : "font-medium")}>{name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {SUBJECT_LABEL[conversation.subject_kind]}
                  </span>
                </span>
                {unread ? (
                  <span
                    className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-semibold text-white tabular-nums"
                    aria-label={`${unread} unread`}
                  >
                    {unread > 99 ? "99+" : unread}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
