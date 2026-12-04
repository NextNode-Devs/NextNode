import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { InboxItem, InboxTab } from "@/entities/conversation";

import { InboxTabs } from "./inbox-tabs";

const item = (id: string, tab: InboxTab, unread_count = 0): InboxItem => ({
  id,
  tab,
  title: `Project ${id}`,
  subtitle: tab === "team" ? "Team chat" : "With Grace",
  preview: "",
  unread_count,
  updated_at: "2026-12-01T15:00:00Z",
});
const ITEMS = [item("t1", "team", 4), item("t2", "team", 2), item("m1", "messages", 1), item("a1", "applications")];

describe("InboxTabs", () => {
  it("names each tab with its unread count", () => {
    render(<InboxTabs items={ITEMS} accountRole="developer" />);
    expect(screen.getByRole("tab", { name: "Team chats, 6 unread" })).toHaveTextContent("Team chats6");
    expect(screen.getByRole("tab", { name: "Direct and hiring, 1 unread" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Applications, No unread messages" })).toBeInTheDocument();
  });

  it("moves between tabs with the arrow keys; each conversation opens", async () => {
    const user = userEvent.setup();
    render(<InboxTabs items={ITEMS} accountRole="developer" />);
    expect(within(screen.getByRole("tabpanel")).getAllByRole("link")).toHaveLength(2);
    await user.click(screen.getByRole("tab", { name: /Team chats/ }));
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /Direct and hiring/ })).toHaveAttribute("aria-selected", "true");
    const link = within(screen.getByRole("tabpanel")).getByRole("link");
    expect(link).toHaveAttribute("href", "/conversations/m1");
    expect(link).toHaveTextContent("No messages yet");
    expect(link).toHaveTextContent("1 unread");
  });

  it("gives a client one list and never a team chat, even if one were sent", () => {
    render(<InboxTabs items={ITEMS} accountRole="client" />);
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByText(/team chat/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/conversations/m1", "/conversations/a1"]);
  });

  it("shows the newest five, then a link to the rest", () => {
    const many = Array.from({ length: 6 }, (_, i) => item(`t${i}`, "team"));
    const { rerender } = render(<InboxTabs items={many} accountRole="developer" />);
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByRole("link", { name: "See all conversations" })).toHaveAttribute("href", "/conversations");
    rerender(<InboxTabs items={many.slice(1)} accountRole="developer" />);
    expect(screen.queryByRole("link", { name: "See all conversations" })).not.toBeInTheDocument();
  });

  it("shows an empty list plainly", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<InboxTabs items={[]} accountRole="developer" />);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("No team chats yet.");
    await user.click(screen.getByRole("tab", { name: /Applications/ }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("No conversations about joining a team yet.");
    unmount();
    render(<InboxTabs items={[]} accountRole="client" />);
    expect(screen.getByText(/No conversations yet/)).toBeInTheDocument();
  });
});
