/**
 * The dashboard inbox (NN-32 #88, A5 #179): every conversation the viewer is
 * in, sorted by the server into three tabs, each with an unread count. Mirrors
 * `conversations` in `GET /api/dashboard/`.
 */

export type InboxTab = "team" | "messages" | "applications";

export const INBOX_TABS: readonly InboxTab[] = ["team", "messages", "applications"];

export const INBOX_TAB_LABEL: Record<InboxTab, string> = {
  team: "Team chats",
  messages: "Direct and hiring",
  applications: "Applications",
};

export type InboxItem = {
  id: string;
  tab: InboxTab;
  /** The project it's about: "Clinic booking app". */
  title: string;
  /** "Team chat", or who it's with: "With Grace". */
  subtitle: string;
  /** The start of the last message; empty before the first one. */
  preview: string;
  unread_count: number;
  updated_at: string;
};

/** Unread messages per tab. */
export function unreadByTab(items: readonly InboxItem[]): Record<InboxTab, number> {
  const counts: Record<InboxTab, number> = { team: 0, messages: 0, applications: 0 };
  for (const item of items) counts[item.tab] += item.unread_count;
  return counts;
}

/** "3 unread", "No unread messages": what a tab's count means, said for screen readers too. */
export const unreadText = (count: number) => (count === 0 ? "No unread messages" : `${count} unread`);
