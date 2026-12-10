"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { FRAME } from "@/entities/conversation";
import { LEAD_UPDATED } from "@/entities/lead-candidacy";
import { NOTIFICATION_CREATED } from "@/entities/notification";
import { useRealtime } from "@/shared/api/realtime";

/** Several frames often arrive for one event (a message and its notification): refresh once. */
const SETTLE_MS = 400;

/** What changes the overview. `team.updated` is left to `TeamLiveRefresh`, beside it in the dashboard frame. */
const FRAMES = [FRAME.newMessage, FRAME.opened, FRAME.closed, LEAD_UPDATED, NOTIFICATION_CREATED];

/**
 * Re-renders the server-rendered overview when something it shows changes, and
 * when live updates come back or the viewer returns to the page (they may have
 * read a conversation meanwhile).
 */
export function OverviewLiveRefresh() {
  const router = useRouter();
  const { connection, state } = useRealtime();
  const live = state.status === "connected";
  const wasLive = useRef(false);

  useEffect(() => {
    if (!live) return;
    if (wasLive.current) router.refresh();
    wasLive.current = true;
  }, [live, router]);

  useEffect(() => {
    if (!connection) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refreshSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), SETTLE_MS);
    };
    const offs = FRAMES.map((type) => connection.on(type, refreshSoon));
    return () => {
      clearTimeout(timer);
      offs.forEach((off) => off());
    };
  }, [connection, router]);

  return null;
}
