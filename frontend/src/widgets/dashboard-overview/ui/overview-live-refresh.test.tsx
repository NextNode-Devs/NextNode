import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OverviewLiveRefresh } from "./overview-live-refresh";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const socket = vi.hoisted(() => {
  const listeners = new Map<string, () => void>();
  const connection = {
    on: (type: string, listener: () => void) => {
      listeners.set(type, listener);
      return () => listeners.delete(type);
    },
  };
  return { listeners, value: { connection, state: { status: "connected" } } };
});
vi.mock("@/shared/api/realtime", () => ({ useRealtime: () => socket.value }));

const status = (value: string) => (socket.value = { ...socket.value, state: { status: value } });

describe("OverviewLiveRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    router.refresh.mockClear();
    status("connected");
  });
  afterEach(() => vi.useRealTimers());

  it("refreshes once for a burst of frames, and stops when it leaves the page", () => {
    const { unmount } = render(<OverviewLiveRefresh />);
    expect(router.refresh).not.toHaveBeenCalled();
    act(() => {
      socket.listeners.get("message.new")!();
      socket.listeners.get("notification.created")!();
      vi.advanceTimersByTime(1000);
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
    unmount();
    expect(socket.listeners.size).toBe(0);
  });

  it("catches up after a dropped connection", () => {
    const { rerender } = render(<OverviewLiveRefresh />);
    status("reconnecting");
    rerender(<OverviewLiveRefresh />);
    expect(router.refresh).not.toHaveBeenCalled();
    status("connected");
    rerender(<OverviewLiveRefresh />);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});
