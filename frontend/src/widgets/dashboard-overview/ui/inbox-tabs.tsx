"use client";

import { ArrowRightIcon, InboxIcon } from "lucide-react";
import Link from "next/link";
import { Tabs } from "radix-ui";

import { INBOX_TAB_LABEL, INBOX_TABS, unreadByTab, unreadText, type InboxItem, type InboxTab } from "@/entities/conversation";
import { formatMessageTime } from "@/shared/lib/format-date";
import { cn } from "@/shared/lib/utils";

type Props = { items: InboxItem[]; accountRole: "developer" | "client" };

/** The newest few per list; the rest are one link away. */
const SHOWN = 5;

const EMPTY: Record<InboxTab, string> = {
  team: "No team chats yet. Join or lead a team and its chat appears here.",
  messages: "No direct or hiring messages yet.",
  applications: "No conversations about joining a team yet.",
};

/**
 * A developer's conversations in three tabs (team chats, direct and hiring,
 * applications to join a team), each with its unread count. Radix Tabs: arrow
 * keys move between tabs, Tab enters the panel.
 *
 * A client gets one plain list: team chats are private to the team (the server
 * never sends them, and this never shows one), and only developers join teams.
 */
export function InboxTabs({ items, accountRole }: Props) {
  if (accountRole === "client") {
    return (
      <InboxList
        items={items.filter((item) => item.tab !== "team")}
        empty="No conversations yet. They start when a developer applies to lead your project, or you invite one."
      />
    );
  }
  const unread = unreadByTab(items);
  return (
    <Tabs.Root defaultValue="team" className="space-y-3">
      <Tabs.List aria-label="Conversations" className="-mx-1 flex gap-1 overflow-x-auto border-b px-1">
        {INBOX_TABS.map((tab) => (
          <Tabs.Trigger
            key={tab}
            value={tab}
            aria-label={`${INBOX_TAB_LABEL[tab]}, ${unreadText(unread[tab])}`}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 text-sm whitespace-nowrap text-muted-foreground",
              "rounded-t-md hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none",
              "data-[state=active]:border-foreground data-[state=active]:font-medium data-[state=active]:text-foreground",
            )}
          >
            {INBOX_TAB_LABEL[tab]}
            {unread[tab] > 0 ? (
              <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums" aria-hidden>
                {unread[tab]}
              </span>
            ) : null}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {INBOX_TABS.map((tab) => (
        <Tabs.Content key={tab} value={tab} className="rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          <InboxList items={items.filter((item) => item.tab === tab)} empty={EMPTY[tab]} />
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}

function InboxList({ items, empty }: { items: InboxItem[]; empty: string }) {
  if (items.length === 0) {
    return (
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <InboxIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        {empty}
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <ul aria-label="Latest conversations" className="divide-y rounded-lg border">
        {items.slice(0, SHOWN).map((item) => (
          <li key={item.id}>
            <Row item={item} />
          </li>
        ))}
      </ul>
      {items.length > SHOWN ? (
        <Link href="/conversations" className="inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline">
          See all conversations <ArrowRightIcon className="size-4" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}

function Row({ item }: { item: InboxItem }) {
  return (
    <Link
      href={`/conversations/${item.id}`}
      className="flex items-start justify-between gap-3 p-3 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
    >
      <span className="min-w-0 space-y-0.5 text-sm">
        <span className={cn("block break-words", item.unread_count > 0 && "font-semibold")}>{item.title}</span>
        <span className="block text-xs break-words text-muted-foreground">{item.subtitle}</span>
        <span className="block truncate text-muted-foreground">{item.preview || "No messages yet"}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">
        {formatMessageTime(item.updated_at)}
        {item.unread_count > 0 ? (
          <span className="rounded-full bg-primary px-1.5 text-primary-foreground tabular-nums">
            {item.unread_count}
            <span className="sr-only"> unread</span>
          </span>
        ) : null}
      </span>
    </Link>
  );
}
