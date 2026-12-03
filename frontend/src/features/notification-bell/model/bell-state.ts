import { MAX_NOTIFICATIONS, type AppNotification, type NotificationPage } from "@/entities/notification";
import type { ApiError } from "@/shared/api/types";

/** Why the list can't be shown to this person: signed out, or the account isn't set up. */
export type DeniedReason = "signed-out" | "not-allowed";

export type BellState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "denied"; reason: DeniedReason; message: string }
  /**
   * `unread` is the server's count: it can be more than the 50 listed.
   * `arrived` is the count when the last push came in, for screen readers.
   */
  | { status: "ready"; items: AppNotification[]; unread: number; arrived: number | null };

export type BellAction =
  | { type: "retry" }
  /** `pushed`: what arrived while the request was on its way, which its answer may not include. */
  | { type: "loaded"; page: NotificationPage; pushed: AppNotification[] }
  | { type: "failed"; error: ApiError }
  | { type: "received"; item: AppNotification }
  | { type: "opened"; id: number }
  | { type: "all-read" }
  | { type: "counted"; unread: number };

export const INITIAL: BellState = { status: "loading" };

type Ready = Extract<BellState, { status: "ready" }>;

function add(state: Ready, item: AppNotification): Ready {
  if (state.items.some(({ id }) => id === item.id)) return state;
  return {
    ...state,
    items: [item, ...state.items].slice(0, MAX_NOTIFICATIONS),
    unread: state.unread + (item.read ? 0 : 1),
  };
}

export function bellReducer(state: BellState, action: BellAction): BellState {
  switch (action.type) {
    case "retry":
      return INITIAL;
    case "loaded":
      return action.pushed.reduce<Ready>(add, {
        status: "ready",
        items: action.page.results,
        unread: action.page.unread_count,
        arrived: null,
      });
    case "failed": {
      const { code, message } = action.error;
      if (code === "UNAUTHENTICATED") return { status: "denied", reason: "signed-out", message };
      if (code === "FORBIDDEN") return { status: "denied", reason: "not-allowed", message };
      // A background refresh that fails keeps the list already on screen.
      return state.status === "ready" ? state : { status: "error", message };
    }
    case "received": {
      if (state.status !== "ready") return state;
      const next = add(state, action.item);
      return next === state ? state : { ...next, arrived: next.unread };
    }
    case "opened": {
      if (state.status !== "ready") return state;
      const wasUnread = state.items.some(({ id, read }) => id === action.id && !read);
      if (!wasUnread) return state;
      return {
        ...state,
        items: state.items.map((item) => (item.id === action.id ? { ...item, read: true } : item)),
        unread: Math.max(0, state.unread - 1),
      };
    }
    case "all-read":
      return state.status === "ready"
        ? { ...state, items: state.items.map((item) => ({ ...item, read: true })), arrived: null }
        : state;
    case "counted":
      return state.status === "ready" ? { ...state, unread: action.unread } : state;
  }
}
