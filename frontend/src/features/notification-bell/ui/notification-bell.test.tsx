import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AppNotification } from "@/entities/notification";
import type { ApiResult } from "@/shared/api/types";

import { NotificationBell } from "./notification-bell";

const toast = vi.fn();
vi.mock("@/shared/lib/toast", () => ({ toast: (input: unknown) => toast(input) }));

const api = { get: vi.fn(), post: vi.fn() };
vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => api }));

const socket = vi.hoisted(() => {
  const listeners = new Set<(frame: unknown) => void>();
  const connection = {
    on: (type: string, listener: (frame: unknown) => void) => {
      if (type === "notification.created") listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { listeners, value: { connection, state: { status: "connected" } } };
});
vi.mock("@/shared/api/realtime", () => ({ useRealtime: () => socket.value }));

const item = (id: number, over: Partial<AppNotification> = {}): AppNotification => ({
  id,
  category: "projects",
  kind: "milestone_submitted",
  title: `Milestone ${id} is ready`,
  body: "Clinic booking app.",
  link: null,
  created_at: "2026-11-30T15:10:00Z",
  read: false,
  ...over,
});
const page = (results: AppNotification[], unread_count = results.filter((n) => !n.read).length) => ({
  ok: true,
  data: { results, unread_count },
});
const failed = (code: string, message: string): ApiResult<never> => ({ ok: false, error: { code, message } });
const push = (notification: unknown) =>
  act(async () => socket.listeners.forEach((listener) => listener({ type: "notification.created", notification })));

const bell = (name: string | RegExp = /^Notifications/) => screen.getByRole("button", { name });
const openBell = async (name: string) => {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name }));
  return { user, dropdown: screen.getByRole("dialog", { name: "Notifications" }) };
};

describe("NotificationBell", () => {
  beforeEach(() => {
    toast.mockClear();
    api.get.mockReset();
    api.post.mockReset();
    socket.listeners.clear();
  });

  it("shows the server's unread count, even above what is listed", async () => {
    api.get.mockResolvedValue(page([item(3), item(2, { read: true })], 64));
    render(<NotificationBell />);
    expect(await screen.findByRole("button", { name: "Notifications, 64 unread" })).toHaveTextContent("9+");
    expect(api.get).toHaveBeenCalledWith("/api/notifications/");
  });

  it("lists an interest request, a handover and a feature change, each linked to its page", async () => {
    api.get.mockResolvedValue(
      page([
        item(3, { kind: "feature_change", title: "A feature changed", link: "/projects/4" }),
        item(2, { kind: "handover_offered", title: "Pet finder is ready to hand over to you", link: "/conversations/c1" }),
        item(1, { kind: "interest_request", category: "hiring", title: "Grace is interested in Pet finder", link: "/projects/9" }),
      ]),
    );
    render(<NotificationBell />);
    const { dropdown } = await openBell("Notifications, 3 unread");
    for (const [name, href] of [
      [/A feature changed/, "/projects/4"],
      [/Pet finder is ready to hand over to you/, "/conversations/c1"],
      [/Grace is interested in Pet finder/, "/projects/9"],
    ] as const) {
      expect(within(dropdown).getByRole("link", { name })).toHaveAttribute("href", href);
    }
  });

  it("opens with the keyboard, lists the newest first, and Esc returns focus to the bell", async () => {
    const user = userEvent.setup();
    api.get.mockResolvedValue(page([item(3), item(2, { read: true })]));
    render(<NotificationBell />);
    await screen.findByRole("button", { name: "Notifications, 1 unread" });
    await user.tab();
    await waitFor(() => expect(bell()).toHaveFocus());
    await user.keyboard("{Enter}");
    const dropdown = screen.getByRole("dialog", { name: "Notifications" });
    // Starts on the title, so a second Enter never marks everything as read.
    expect(within(dropdown).getByRole("heading", { name: "Notifications" })).toHaveFocus();
    const items = within(dropdown).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Unread: Milestone 3 is ready");
    expect(items[1]).not.toHaveTextContent("Unread");
    expect(within(dropdown).queryByText("Prototype")).not.toBeInTheDocument();
    expect(within(dropdown).getByRole("link", { name: "Notification settings" })).toHaveAttribute("href", "/settings#notifications");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(bell()).toHaveFocus());
  });

  it("shows a pushed notification as a toast, adds one to the count and announces it, once", async () => {
    api.get.mockResolvedValue(page([item(3)]));
    render(<NotificationBell />);
    const { dropdown } = await openBell("Notifications, 1 unread");
    await push(item(4));
    await push(item(4));
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith({ title: "Milestone 4 is ready", description: "Clinic booking app.", tone: "info" });
    expect(within(dropdown).getAllByRole("listitem")[0]).toHaveTextContent("Milestone 4 is ready");
    expect(bell("Notifications, 2 unread")).toBeInTheDocument();
    expect(screen.getByText("New notification. 2 unread.")).toBeInTheDocument();
  });

  it("ignores a frame without a notification, and shows an unknown kind safely", async () => {
    api.get.mockResolvedValue(page([]));
    render(<NotificationBell />);
    const { dropdown } = await openBell("Notifications, none unread");
    await push(undefined);
    expect(toast).not.toHaveBeenCalled();
    await push(item(9, { kind: "from_the_future", title: "raw_title", link: "//evil.example" }));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Project update" }));
    expect(within(dropdown).getByRole("listitem")).toHaveTextContent("Project update");
    expect(within(within(dropdown).getByRole("listitem")).queryByRole("link")).not.toBeInTheDocument();
  });

  it("keeps a notification pushed while the list is still loading", async () => {
    let answer: (value: unknown) => void = () => {};
    api.get.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<NotificationBell />);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    await push(item(4));
    await act(async () => answer(page([item(3)])));
    expect(bell("Notifications, 2 unread")).toBeInTheDocument();
  });

  it("marks one as read when it is opened, and links to what happened", async () => {
    api.get.mockResolvedValue(page([item(3, { link: "/projects/4/milestones" }), item(2)]));
    api.post.mockResolvedValue({ ok: true, data: { unread_count: 1 } });
    render(<NotificationBell />);
    const { user, dropdown } = await openBell("Notifications, 2 unread");
    expect(within(dropdown).getByRole("link", { name: /Milestone 3/ })).toHaveAttribute("href", "/projects/4/milestones");
    await user.click(within(dropdown).getByRole("button", { name: /Milestone 2/ }));
    expect(api.post).toHaveBeenCalledWith("/api/notifications/2/read/");
    expect(bell("Notifications, 1 unread")).toBeInTheDocument();
    await user.click(within(dropdown).getByRole("button", { name: /Milestone 2/ }));
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it("puts the count back and says so when marking as read fails", async () => {
    api.get.mockResolvedValue(page([item(2)]));
    api.post.mockResolvedValue(failed("UNREACHABLE", "The API could not be reached."));
    render(<NotificationBell />);
    const { user, dropdown } = await openBell("Notifications, 1 unread");
    await user.click(within(dropdown).getByRole("button", { name: /Milestone 2/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ tone: "error" })));
    expect(await screen.findByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();
  });

  it("marks all as read and keeps focus inside the dropdown", async () => {
    api.get.mockResolvedValue(page([item(3), item(2)], 60));
    api.post.mockResolvedValue({ ok: true, data: { unread_count: 0 } });
    render(<NotificationBell />);
    const { user, dropdown } = await openBell("Notifications, 60 unread");
    await user.click(within(dropdown).getByRole("button", { name: "Mark all as read" }));
    expect(api.post).toHaveBeenCalledWith("/api/notifications/read-all/");
    expect(await screen.findByRole("button", { name: "Notifications, none unread" })).toBeInTheDocument();
    expect(within(dropdown).queryByRole("button", { name: "Mark all as read" })).not.toBeInTheDocument();
    expect(within(dropdown).getByRole("heading", { name: "Notifications" })).toHaveFocus();
    expect(screen.getByText("All notifications are read.")).toBeInTheDocument();
  });

  it("shows loading with no count yet", async () => {
    api.get.mockReturnValue(new Promise(() => {}));
    render(<NotificationBell />);
    await openBell("Notifications");
    expect(screen.getByRole("status", { name: "Loading notifications" })).toBeInTheDocument();
  });

  it("says when the list can't load, and tries again", async () => {
    api.get.mockResolvedValueOnce(failed("UNREACHABLE", "The API could not be reached.")).mockResolvedValue(page([]));
    render(<NotificationBell />);
    const { user } = await openBell("Notifications");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load your notifications. The API could not be reached.");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/No notifications yet/)).toBeInTheDocument();
  });

  it("explains a signed-out session and an account that isn't set up", async () => {
    api.get.mockResolvedValue(failed("UNAUTHENTICATED", "x"));
    const { unmount } = render(<NotificationBell />);
    await openBell("Notifications");
    expect(await screen.findByRole("alert")).toHaveTextContent("You're signed out.");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
    unmount();
    api.get.mockResolvedValue(failed("FORBIDDEN", "Finish setting up your account first."));
    render(<NotificationBell />);
    await openBell("Notifications");
    expect(await screen.findByRole("alert")).toHaveTextContent("Finish setting up your account first.");
    expect(screen.getByRole("link", { name: "Set up your account" })).toHaveAttribute("href", "/onboarding");
  });
});
