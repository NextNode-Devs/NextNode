import {
  ArchiveIcon,
  BellIcon,
  CalendarPlusIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClipboardCheckIcon,
  CodeIcon,
  CrownIcon,
  HandshakeIcon,
  LightbulbIcon,
  RotateCcwIcon,
  ShieldAlertIcon,
  StarIcon,
  UnplugIcon,
  UserMinusIcon,
  UserPlusIcon,
  type LucideIcon,
} from "lucide-react";

import {
  NOTIFICATION_CATEGORIES,
  type AppNotification,
  type NotificationAudience,
  type NotificationCategory,
} from "./notification";

/** Every kind the server sends today, plus `feature_change` (NN-49), which no backend code sends yet. */
const KIND_ICON = new Map<string, LucideIcon>([
  ["milestone_submitted", ClipboardCheckIcon],
  ["milestone_approved", CircleCheckIcon],
  ["milestone_revision_requested", RotateCcwIcon],
  ["final_approval_waiting", ClipboardCheckIcon],
  ["project_archived", ArchiveIcon],
  ["project_cancelled", CircleXIcon],
  ["rating_received", StarIcon],
  ["meeting_added", CalendarPlusIcon],
  ["invite_link_used", UserPlusIcon],
  ["member_left", UserMinusIcon],
  ["member_removed", UserMinusIcon],
  ["removed_from_team", UserMinusIcon],
  ["lead_left", UserMinusIcon],
  ["lead_proposed", CrownIcon],
  ["lead_approved", CrownIcon],
  ["lead_changed", CrownIcon],
  ["lead_declined", CircleXIcon],
  ["repo_ready", CodeIcon],
  ["repo_admin_changed", CodeIcon],
  ["repo_transfer_started", CodeIcon],
  ["repo_access_requested", UserPlusIcon],
  ["repo_access_flagged", ShieldAlertIcon],
  ["repo_disconnected", UnplugIcon],
  ["activity_check", ClipboardCheckIcon],
  ["interest_request", LightbulbIcon],
  ["interest_accepted", CircleCheckIcon],
  ["interest_declined", CircleXIcon],
  ["interest_lead_requested", UserPlusIcon],
  ["handover_offered", HandshakeIcon],
  ["handover_accepted", HandshakeIcon],
  ["handover_declined", CircleXIcon],
  ["handover_withdrawn", CircleXIcon],
  ["feature_change", LightbulbIcon],
]);

const FALLBACK_TITLE: Record<NotificationCategory, string> = {
  hiring: "Hiring update",
  team: "Team update",
  projects: "Project update",
  payments: "Payment update",
  messages: "New message",
};

/** Client wording for the kinds whose server title says "repository" (glossary: "Code link"). */
const CLIENT_TITLE = new Map<string, string | ((title: string) => string)>([
  ["repo_admin_changed", "Someone new looks after your code link"],
  ["repo_transfer_started", "Your code link is being transferred"],
  ["repo_access_requested", (title) => title.replace(/ to the repository$/, " to your code link")],
  ["repo_access_flagged", "Someone outside the team can open your code link"],
  ["repo_disconnected", "Your code link is disconnected"],
]);

export type NotificationPresentation = { Icon: LucideIcon; title: string; body: string; categoryLabel: string };

/**
 * How a notification reads. A kind this client doesn't know (or a blank title)
 * gets the plain bell and a general title from its category; the server's own
 * sentence still shows as plain text underneath.
 */
export function presentNotification(item: AppNotification, audience?: NotificationAudience): NotificationPresentation {
  const category = NOTIFICATION_CATEGORIES.find(({ id }) => id === item.category);
  const categoryLabel = category?.label ?? "NextNode";
  const fallback = category ? FALLBACK_TITLE[category.id] : "New notification";
  const Icon = KIND_ICON.get(item.kind);
  if (!Icon) return { Icon: BellIcon, title: fallback, body: item.body, categoryLabel };

  const title = item.title.trim() || fallback;
  const clientTitle = audience === "client" ? CLIENT_TITLE.get(item.kind) : undefined;
  if (!clientTitle) return { Icon, title, body: item.body, categoryLabel };
  return {
    Icon,
    title: typeof clientTitle === "string" ? clientTitle : clientTitle(title),
    body: item.body.replace("the repository for", "the code link for"),
    categoryLabel,
  };
}
