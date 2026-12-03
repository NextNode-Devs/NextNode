import { BellOffIcon, LockIcon, RotateCwIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";

import { presentNotification, type AppNotification, type NotificationAudience } from "@/entities/notification";
import { formatMessageTime } from "@/shared/lib/format-date";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/shadcn/button";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";

import type { BellState } from "../model/bell-state";

type Props = {
  state: BellState;
  audience?: NotificationAudience;
  onRetry: () => void;
  onOpen: (item: AppNotification) => void;
  /** A link out of the dropdown was followed. */
  onLeave: () => void;
};

/** The dropdown's body: loading, error, permission denied, empty or the list, newest first. */
export function NotificationList({ state, audience, onRetry, onOpen, onLeave }: Props) {
  if (state.status === "loading") {
    return (
      <div role="status" aria-label="Loading notifications" className="space-y-2">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div role="alert" className="space-y-2">
        <p className="flex items-start gap-2 text-destructive">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          We couldn&apos;t load your notifications. {state.message}
        </p>
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RotateCwIcon aria-hidden data-icon="inline-start" />
          Try again
        </Button>
      </div>
    );
  }
  if (state.status === "denied") {
    const signedOut = state.reason === "signed-out";
    return (
      <div role="alert" className="space-y-2">
        <p className="flex items-start gap-2">
          <LockIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          {signedOut ? "You're signed out. Sign in again to see your notifications." : state.message}
        </p>
        <Button asChild size="sm" variant="outline">
          <Link href={signedOut ? "/sign-in" : "/onboarding"} onClick={onLeave}>
            {signedOut ? "Sign in" : "Set up your account"}
          </Link>
        </Button>
      </div>
    );
  }
  if (state.items.length === 0) {
    return (
      <p className="flex items-start gap-2 py-2 text-muted-foreground">
        <BellOffIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        {audience === "client"
          ? "No notifications yet. Progress on your projects and changes to their teams will show up here."
          : "No notifications yet. Milestones, meetings and team changes will show up here."}
      </p>
    );
  }
  return (
    <ul aria-label="Notifications, newest first" className="-mx-1 max-h-80 divide-y overflow-y-auto">
      {state.items.map((item) => (
        <li key={item.id}>
          <Row item={item} audience={audience} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
}

const ROW =
  "flex w-full items-start gap-2 rounded-md px-1 py-2 text-left hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none";

/** A link to what happened, or a button that only marks it as read when there is nothing to open. */
function Row({ item, audience, onOpen }: Pick<Props, "audience" | "onOpen"> & { item: AppNotification }) {
  const { Icon, title, body, categoryLabel } = presentNotification(item, audience);
  const content = (
    <>
      <span className="relative mt-0.5 shrink-0" aria-hidden>
        <Icon className={cn("size-4", item.read && "text-muted-foreground")} />
        {item.read ? null : <span className="absolute -top-1 -right-1 size-2 rounded-full bg-primary ring-2 ring-popover" />}
      </span>
      <span className="min-w-0 flex-1 space-y-0.5">
        <span className={cn("block break-words", !item.read && "font-semibold")}>
          {item.read ? null : <span className="sr-only">Unread: </span>}
          {title}
        </span>
        {body ? <span className="block break-words text-muted-foreground">{body}</span> : null}
        <span className="block text-xs text-muted-foreground">
          {[categoryLabel, formatMessageTime(item.created_at)].filter(Boolean).join(" · ")}
        </span>
      </span>
    </>
  );
  return item.link ? (
    <Link href={item.link} prefetch={false} onClick={() => onOpen(item)} className={ROW}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={() => onOpen(item)} className={ROW}>
      {content}
    </button>
  );
}
