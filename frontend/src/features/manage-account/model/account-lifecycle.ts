import type { AccountStatus } from "@/shared/lib/account-status";

/** NN-48 (#191): what the two confirmation pop-ups are about. */
export type AccountAction = "deactivate" | "delete";

export type ProjectRef = { project_id: number; title: string; role: string };

/** Mirrors `GET /api/me/account/`: what deactivating or deleting would do. */
export type AccountLifecycle = {
  status: AccountStatus;
  role: "developer" | "client";
  can_deactivate: boolean;
  can_delete: boolean;
  /** Unfinished client projects: both actions wait until they're done. */
  blocked_by: ProjectRef[];
  /** Developer projects the person leads: the team is asked at once if it's still active. */
  led_developer_projects: ProjectRef[];
  /** Every team the person is on; deleting ends these seats. */
  teams: ProjectRef[];
  certificate_count: number;
};

const titles = (refs: ProjectRef[]) => refs.map((r) => `“${r.title}”`).join(", ");

export const ACTION_TEXT: Record<
  AccountAction,
  { title: string; confirmTitle: string; next: string; confirm: string; working: string }
> = {
  deactivate: {
    title: "Deactivate your account?",
    confirmTitle: "Are you sure you want to deactivate your account?",
    next: "Deactivate",
    confirm: "Deactivate account",
    working: "Deactivating…",
  },
  delete: {
    title: "Delete your account permanently?",
    confirmTitle: "Are you sure you want to delete your account?",
    next: "Delete",
    confirm: "Delete account",
    working: "Deleting…",
  },
};

/** Why the action can't go ahead now, or null. */
export function blockedReason(action: AccountAction, preview: AccountLifecycle): string | null {
  if (preview.blocked_by.length === 0) return null;
  const verb = action === "deactivate" ? "deactivate" : "delete";
  return `You can't ${verb} your account while you're on a client project that isn't finished: ${titles(preview.blocked_by)}. Finish the project first.`;
}

/** The first pop-up's explanation, one line per consequence, exactly as built. */
export function consequences(action: AccountAction, preview: AccountLifecycle): string[] {
  const led = preview.led_developer_projects;
  const checkLine = led.length
    ? `On the project${led.length === 1 ? "" : "s"} you lead (${titles(led)}), your team is asked straight away whether the project is still active. The first member to confirm becomes Assistant Lead; if nobody confirms within 7 days, the project is closed.`
    : null;
  if (action === "deactivate") {
    return [
      "Deactivating signs you out until you activate your account again. To come back, sign in and choose Activate.",
      "Your profile, portfolio, projects and messages stay safe, but others can't see your profile or your projects in Developers, the project feed or suggestions.",
      "Nobody can invite you, apply to your projects or send you new messages. Teammates still see your name in their teams and chats, marked “Deactivated”.",
      ...(checkLine ? [checkLine] : []),
    ];
  }
  const removed =
    preview.role === "developer"
      ? `your profile and portfolio (headline, bio, skills, project links, GitHub username${preview.certificate_count ? `, ${preview.certificate_count} certificate${preview.certificate_count === 1 ? "" : "s"}` : ""}, shipped projects)`
      : "your client profile (company name and industry)";
  return [
    `Deleting your account can't be undone. It permanently removes ${removed}, your notifications and your NextNode sign-in.`,
    ...(preview.teams.length
      ? [`You leave your team${preview.teams.length === 1 ? "" : "s"} (${titles(preview.teams)}); a spot opens on each.`]
      : []),
    ...(checkLine ? [checkLine] : []),
    "Applications, invitations and requests still waiting on you are closed.",
    "Kept for other people's records: your messages, payments, offers and signed agreements. They'll show you as “NextNode User”.",
  ];
}
