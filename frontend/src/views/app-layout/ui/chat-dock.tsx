"use client";

import { ArrowLeftIcon, ExternalLinkIcon, Maximize2Icon, MessageCircleIcon, Minimize2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { isGroupChat, type Conversation } from "@/entities/conversation";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/shadcn/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/shadcn/tabs";
import { ConversationChat } from "@/widgets/conversation-chat";
import { ConversationListView, useConversationList } from "@/widgets/conversation-list";

type Tab = "direct" | "groups";

const TABS: { id: Tab; label: string; filter: (c: Conversation) => boolean; empty: string }[] = [
  {
    id: "direct",
    label: "Direct",
    filter: (c) => !isGroupChat(c),
    empty: "No one-to-one chats yet. They open when someone applies, invites or asks about a project.",
  },
  {
    id: "groups",
    label: "Groups",
    filter: isGroupChat,
    empty: "No team chats yet. Each team you join has one.",
  },
];

const countLabel = (n: number) => (n > 99 ? "99+" : String(n));

/**
 * The chat bubble, bottom right on every signed-in page except the full
 * Conversations page: open chats in two tabs (one-to-one, and team groups),
 * a red count of unread messages, a conversation opened in place, and a
 * button to widen the panel to the full width or go to the full page.
 */
export function ChatDock({ myAccountId }: { myAccountId: number }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const [tab, setTab] = useState<Tab>("direct");
  const [active, setActive] = useState<string | null>(null);
  const state = useConversationList(myAccountId, open ? active : null);
  const bubble = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);

  // Closing the panel hands focus back to the bubble that opened it.
  useEffect(() => {
    if (open) opened.current = true;
    else if (opened.current) bubble.current?.focus();
  }, [open]);

  const unread = useMemo(() => {
    const counts: Record<Tab, number> = { direct: 0, groups: 0 };
    if (state.status !== "ready") return counts;
    for (const c of state.conversations) counts[isGroupChat(c) ? "groups" : "direct"] += c.unread_count;
    return counts;
  }, [state]);
  const total = unread.direct + unread.groups;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // The Conversations page is the full-screen chat already.
  if (pathname.startsWith("/conversations")) return null;

  if (!open) {
    return (
      <Button
        ref={bubble}
        type="button"
        size="icon-lg"
        onClick={() => setOpen(true)}
        aria-label={total ? `Chats, ${total} unread` : "Chats"}
        className="fixed right-4 bottom-4 z-40 size-14 rounded-full shadow-lg sm:right-6 sm:bottom-6"
      >
        <MessageCircleIcon className="size-6" aria-hidden />
        {total ? (
          <span
            aria-hidden
            className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-semibold text-white tabular-nums ring-2 ring-background"
          >
            {countLabel(total)}
          </span>
        ) : null}
      </Button>
    );
  }

  const list = (filter: (c: Conversation) => boolean, empty: string) => (
    <ConversationListView
      state={state}
      myAccountId={myAccountId}
      activeId={active}
      filter={filter}
      onOpen={setActive}
      emptyText={empty}
    />
  );
  const chat = active ? (
    <ConversationChat
      key={active}
      conversationId={active}
      myAccountId={myAccountId}
      embedded
      size={wide ? "fill" : "compact"}
    />
  ) : null;

  return (
    <section
      aria-label="Chats"
      className={cn(
        "fixed z-40 flex flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl",
        wide
          ? "inset-2 sm:inset-3 md:top-20"
          : "inset-x-2 bottom-2 h-[min(36rem,calc(100dvh-5rem))] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[24rem]",
      )}
    >
      <header className="flex shrink-0 items-center gap-1 border-b px-3 py-2">
        {active && !wide ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setActive(null)}
            aria-label="Back to chats"
          >
            <ArrowLeftIcon aria-hidden />
          </Button>
        ) : null}
        <h2 className="flex-1 truncate px-1 font-semibold">Chats</h2>
        <Button asChild variant="ghost" size="icon-sm" aria-label="Open the Conversations page">
          <Link href={active ? `/conversations/${active}` : "/conversations"} onClick={() => setOpen(false)}>
            <ExternalLinkIcon aria-hidden />
          </Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => setWide((now) => !now)}
          aria-label={wide ? "Make the chat panel smaller" : "Open the chat panel full width"}
          aria-pressed={wide}
        >
          {wide ? <Minimize2Icon aria-hidden /> : <Maximize2Icon aria-hidden />}
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" onClick={() => setOpen(false)} aria-label="Close chats">
          <XIcon aria-hidden />
        </Button>
      </header>

      <div className={cn("flex min-h-0 flex-1", wide && "md:grid md:grid-cols-[20rem_minmax(0,1fr)]")}>
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as Tab)}
          className={cn("min-h-0 flex-1 gap-0", active && !wide && "hidden", wide && "md:border-r")}
        >
          <TabsList className="m-3 mb-1 h-auto! w-fit">
            {TABS.map(({ id, label }) => (
              <TabsTrigger key={id} value={id} className="h-auto! gap-1.5 px-3 py-1">
                {label}
                {unread[id] ? (
                  <span
                    className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-semibold text-white tabular-nums"
                    aria-label={`${unread[id]} unread`}
                  >
                    {countLabel(unread[id])}
                  </span>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
          {TABS.map(({ id, filter, empty }) => (
            <TabsContent key={id} value={id} className="min-h-0 overflow-y-auto p-2">
              {list(filter, empty)}
            </TabsContent>
          ))}
        </Tabs>
        {chat ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col p-2">{chat}</div>
        ) : wide ? (
          <p className="hidden flex-1 items-center justify-center p-8 text-sm text-muted-foreground md:flex">
            Choose a chat to read and reply.
          </p>
        ) : null}
      </div>
    </section>
  );
}
