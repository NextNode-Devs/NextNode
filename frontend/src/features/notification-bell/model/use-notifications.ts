"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATION_CREATED,
  parseNotificationCreated,
  presentNotification,
  type AppNotification,
  type NotificationAudience,
} from "@/entities/notification";
import { useApiClient } from "@/shared/api/browser-client";
import { useRealtime } from "@/shared/api/realtime";
import { toast } from "@/shared/lib/toast";

import { bellReducer, INITIAL } from "./bell-state";

/**
 * The "mark read" request still on its way. Opening a notification changes the
 * page, and the next page's bell loads straight away: it waits for this, or it
 * would show the same notification as unread again.
 */
let marking: Promise<unknown> = Promise.resolve();

/**
 * The bell's list and count: loaded on mount and again whenever live updates
 * come back, so nothing sent while offline stays missing. A push goes to the
 * top, adds one to the count and shows as a toast (NN-31).
 */
export function useNotifications(audience?: NotificationAudience) {
  const api = useApiClient();
  const { connection, state: socket } = useRealtime();
  const [state, dispatch] = useReducer(bellReducer, INITIAL);
  const [arrivals, setArrivals] = useState(0);
  const [markingAll, setMarkingAll] = useState(false);
  /** Only the newest request may answer; older ones are out of date. */
  const request = useRef(0);
  const loading = useRef(false);
  /** What was pushed since the newest request (a list or a mark) started. */
  const pushed = useRef<AppNotification[]>([]);
  const seen = useRef(new Set<number>());

  const load = useCallback(async () => {
    const mine = ++request.current;
    loading.current = true;
    await marking;
    if (mine !== request.current) return;
    pushed.current = [];
    const result = await listNotifications(api);
    if (mine !== request.current) return;
    loading.current = false;
    if (result.ok) dispatch({ type: "loaded", page: result.data, pushed: pushed.current });
    else dispatch({ type: "failed", error: result.error });
  }, [api]);

  const cancel = useCallback(() => {
    request.current++;
  }, []);

  const live = socket.status === "connected";
  useEffect(() => {
    void load();
    return cancel;
  }, [load, cancel, live]);

  useEffect(() => {
    if (!connection) return;
    return connection.on(NOTIFICATION_CREATED, (frame) => {
      const item = parseNotificationCreated(frame);
      if (!item || seen.current.has(item.id)) return;
      seen.current.add(item.id);
      pushed.current = [...pushed.current, item];
      dispatch({ type: "received", item });
      setArrivals((count) => count + 1);
      const { title, body } = presentNotification(item, audience);
      toast({ title, description: body || undefined, tone: "info" });
    });
  }, [connection, audience]);

  /** Takes the server's new count, or asks for the list again when something else happened meanwhile. */
  const mark = useCallback(
    async (send: () => ReturnType<typeof markNotificationRead>, failure: string): Promise<boolean> => {
      // A list on its way was written before this, so its answer is dropped and asked for again.
      const interrupted = loading.current;
      const mine = ++request.current;
      pushed.current = [];
      const sending = send();
      marking = Promise.allSettled([marking, sending]);
      const result = await sending;
      if (!result.ok) toast({ title: failure, description: result.error.message, tone: "error" });
      if (mine !== request.current) return result.ok; // something newer will answer
      if (!result.ok || interrupted || pushed.current.length > 0) void load();
      else dispatch({ type: "counted", unread: result.data.unread_count });
      return result.ok;
    },
    [load],
  );

  const open = useCallback(
    (item: AppNotification) => {
      if (item.read) return;
      dispatch({ type: "opened", id: item.id });
      void mark(() => markNotificationRead(api, item.id), "We couldn't mark that notification as read");
    },
    [api, mark],
  );

  const markAll = useCallback(async () => {
    setMarkingAll(true);
    const ok = await mark(() => markAllNotificationsRead(api), "We couldn't mark your notifications as read");
    if (ok) dispatch({ type: "all-read" });
    setMarkingAll(false);
    return ok;
  }, [api, mark]);

  const retry = useCallback(() => {
    dispatch({ type: "retry" });
    void load();
  }, [load]);

  return { state, arrivals, markingAll, open, markAll, retry };
}
