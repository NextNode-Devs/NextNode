/**
 * Notifications (NN-19, A3 #177), as `GET /api/notifications/` and the
 * `notification.created` socket frame send them. Parsed defensively: the
 * server may learn new kinds before this client does.
 */

/** The settings page (shared with Jay, #102; further settings join `/settings/*`). */
/** Notification options are a section of the one Settings page. */
export const NOTIFICATION_SETTINGS_PATH = "/settings#notifications";

/** The API returns at most this many, newest first; the list never grows past it. */
export const MAX_NOTIFICATIONS = 50;

/** What a notification is about; each category can be turned on or off. */
export type NotificationCategory = "hiring" | "team" | "projects" | "payments" | "messages";

/** Who is reading: clients get plain words (glossary, docs/backlog-phase-3.md B7). */
export type NotificationAudience = "client" | "developer";

export const NOTIFICATION_CATEGORIES: readonly {
  id: NotificationCategory;
  label: string;
  description: string;
  /** Said to clients instead, where the developer wording is technical. */
  clientDescription?: string;
}[] = [
  { id: "hiring", label: "Hiring", description: "Applications, invitations and offers." },
  {
    id: "team",
    label: "Team",
    description: "Someone joins or leaves, a new Team Lead is proposed, or the repository changes.",
    clientDescription: "Someone joins or leaves, a new Team Lead is proposed, or your code link changes.",
  },
  {
    id: "projects",
    label: "Projects",
    description: "Milestones submitted, approved or sent back, meetings and ratings.",
    clientDescription: "Progress on your project, work waiting for your check, meetings and ratings.",
  },
  { id: "payments", label: "Payments", description: "Deposits, refunds and cancelled projects." },
  { id: "messages", label: "Messages", description: "New messages in your conversations." },
];

export type AppNotification = {
  id: number;
  /** A `NotificationCategory`, or one this client doesn't know yet. */
  category: string;
  /** What happened, e.g. `milestone_submitted`; see `presentNotification`. */
  kind: string;
  title: string;
  body: string;
  /** A path inside NextNode, or null when there is nothing to open. */
  link: string | null;
  created_at: string;
  read: boolean;
};

export type NotificationPage = { results: AppNotification[]; unread_count: number };

export type Channel = "in_app" | "email";

export type NotificationSettings = Record<NotificationCategory, Record<Channel, boolean>>;

/** The server's own defaults: everything in the app; email for what needs action soon. */
export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  hiring: { in_app: true, email: true },
  team: { in_app: true, email: true },
  projects: { in_app: true, email: true },
  payments: { in_app: true, email: true },
  messages: { in_app: true, email: false },
};

/** The bell's name, count included: "Notifications, 3 unread". */
export function bellLabel(unread: number | null): string {
  if (unread === null) return "Notifications";
  return unread === 0 ? "Notifications, none unread" : `Notifications, ${unread} unread`;
}

/** Only a path inside this site: never another host (`//evil.example`, `/\evil.example`) or a script. */
export function safeLink(value: unknown): string | null {
  return typeof value === "string" && /^\/(?![/\\])[^\\\s]*$/.test(value) ? value : null;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** One notification from the API or the socket; null when it isn't one. */
export function parseNotification(value: unknown): AppNotification | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "number") return null;
  return {
    id: raw.id,
    category: text(raw.category),
    kind: text(raw.kind),
    title: text(raw.title),
    body: text(raw.body),
    link: safeLink(raw.link),
    created_at: text(raw.created_at),
    read: raw.read === true,
  };
}
