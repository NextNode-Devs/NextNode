"use client";

import { BellIcon, CheckCheckIcon, SettingsIcon } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";

import { bellLabel, NOTIFICATION_SETTINGS_PATH, type NotificationAudience } from "@/entities/notification";
import { Button } from "@/shared/ui/shadcn/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/shadcn/popover";

import { useNotifications } from "../model/use-notifications";
import { NotificationList } from "./notification-list";

/**
 * The header's bell (NN-19, A3 #177). Its name carries the unread count
 * ("Notifications, 3 unread"), and a polite live region speaks only when a
 * notification arrives or all are marked as read. Radix Popover: Esc or a
 * click outside closes it, and focus returns to the bell.
 */
export function NotificationBell({ audience }: { audience?: NotificationAudience }) {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);
  const [cleared, setCleared] = useState(false);
  const { state, arrivals, markingAll, open: openItem, markAll, retry } = useNotifications(audience);
  const unread = state.status === "ready" ? state.unread : null;

  const arrived = state.status === "ready" ? state.arrived : null;
  const announcement =
    arrived !== null ? `New notification. ${arrived} unread.` : cleared && unread === 0 ? "All notifications are read." : "";

  const clear = async () => {
    setCleared(false);
    if (!(await markAll())) return;
    setCleared(true);
    // The button is about to go: keep the keyboard inside the dropdown.
    title.current?.focus();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-lg" aria-label={bellLabel(unread)} className="relative">
          <BellIcon aria-hidden />
          {unread ? (
            <span
              aria-hidden
              className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[0.65rem] leading-4 font-semibold text-primary-foreground tabular-nums"
            >
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <span role="status" aria-live="polite" className="sr-only">
        {/* Keyed, so a second arrival with the same count is read out too. */}
        <span key={arrivals}>{announcement}</span>
      </span>
      <PopoverContent
        align="end"
        collisionPadding={16}
        className="w-[min(22rem,calc(100vw-2rem))] gap-3"
        aria-labelledby={titleId}
        onOpenAutoFocus={(event) => {
          // Radix skips links, so it would start on "Mark all as read": a second Enter would clear everything.
          event.preventDefault();
          title.current?.focus();
        }}
      >
        <h2 id={titleId} ref={title} tabIndex={-1} className="font-medium outline-none">
          Notifications
        </h2>
        <NotificationList
          state={state}
          audience={audience}
          onRetry={retry}
          onOpen={(item) => {
            openItem(item);
            if (item.link) setOpen(false);
          }}
          onLeave={() => setOpen(false)}
        />
        <div className="flex flex-wrap gap-2 border-t pt-3">
          {unread ? (
            <Button size="sm" variant="outline" aria-disabled={markingAll} onClick={() => (markingAll ? null : void clear())}>
              <CheckCheckIcon aria-hidden data-icon="inline-start" />
              {markingAll ? "Marking…" : "Mark all as read"}
            </Button>
          ) : null}
          <Button asChild size="sm" variant="ghost">
            <Link href={NOTIFICATION_SETTINGS_PATH} onClick={() => setOpen(false)}>
              <SettingsIcon aria-hidden data-icon="inline-start" />
              Notification settings
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
