/**
 * The unified dashboard (NN-32 #88, A5 #179): the viewer's projects with their
 * role on each, and what needs their attention. Mirrors `projects` and
 * `attention` in `GET /api/dashboard/`.
 */
import type { ProjectCard } from "./project";

export type ProjectRole = "lead" | "assistant_lead" | "member" | "client";

export const PROJECT_ROLE_LABEL: Record<ProjectRole, string> = {
  lead: "Team Lead",
  assistant_lead: "Assistant Lead",
  member: "Developer",
  client: "Client",
};

/** Filter order: the roles with the most to do first. */
export const PROJECT_ROLES: readonly ProjectRole[] = ["lead", "assistant_lead", "member", "client"];

export type DashboardProject = {
  project: Pick<ProjectCard, "id" | "kind" | "status" | "title">;
  role: ProjectRole;
  /** `false` once the viewer has left or been removed: listed, but nothing opens. */
  has_access: boolean;
};

export type AttentionKind =
  | "review_milestone"
  | "review_offer"
  | "applicants_waiting"
  | "invitation_waiting"
  | "activity_check";

/** Something waiting on the viewer, with the one action that resolves it. */
export type AttentionItem = {
  id: string;
  kind: AttentionKind;
  project_id: number;
  project_title: string;
  /** The viewer's role on that project; `null` for an invitation to a project they aren't on yet. */
  role: ProjectRole | null;
  text: string;
  action_label: string;
  /** The in-app page where the action is taken. */
  link: string;
};
