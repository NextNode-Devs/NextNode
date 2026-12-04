import type { InboxItem } from "@/entities/conversation";
import { MILESTONE_STATUS_LABEL, type MilestoneStatus } from "@/entities/milestone";
import { PROJECT_ROLES, type AttentionItem, type DashboardProject, type ProjectRole } from "@/entities/project";
import type { ProjectUpdate } from "@/entities/project-update";

export type RoleFilter = "all" | ProjectRole;

/** How far along a client project is. Only once the client has accepted an offer with milestones. */
export type ProjectProgress = {
  milestones_done: number;
  milestones_total: number;
  /** `null` once every milestone is approved. */
  next_milestone: { sequence: number; title: string; due_date: string; status: MilestoneStatus } | null;
  /** The deposit and the final payment, once Stripe confirms each. A refund is taken off. */
  paid_cents: number;
  total_cents: number;
};

export type OverviewProject = DashboardProject & {
  /** A posted client project with no Team Lead yet. */
  needs_lead: boolean;
  progress: ProjectProgress | null;
  latest_update: ProjectUpdate | null;
};

/** `GET /api/dashboard/`. */
export type OverviewData = {
  projects: OverviewProject[];
  attention: AttentionItem[];
  conversations: InboxItem[];
};

/** The roles the viewer actually holds, in filter order, each with how many projects. */
export function roleOptions(projects: readonly { role: ProjectRole }[]): { role: ProjectRole; count: number }[] {
  return PROJECT_ROLES.map((role) => ({ role, count: projects.filter((p) => p.role === role).length })).filter(
    (option) => option.count > 0,
  );
}

/** Items for one role. Items with no role (an invitation to a project they aren't on) show under All only. */
export function byRole<T extends { role: ProjectRole | null }>(items: readonly T[], filter: RoleFilter): T[] {
  return filter === "all" ? [...items] : items.filter((item) => item.role === filter);
}

/** A milestone's status in the viewer's words: clients get the glossary's (docs/backlog-phase-3.md, B7). */
export function milestoneStatusText(status: MilestoneStatus, role: ProjectRole): string {
  return role === "client" && status === "under_review" ? "Waiting for your check" : MILESTONE_STATUS_LABEL[status];
}

/** Whole percent of milestones approved, always 0 to 100. */
export function percentDone({ milestones_done: done, milestones_total: total }: ProjectProgress): number {
  return total > 0 ? Math.min(100, Math.max(0, Math.round((done / total) * 100))) : 0;
}
