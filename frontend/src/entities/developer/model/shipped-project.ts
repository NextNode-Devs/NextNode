import type { Skill } from "./developer";

/**
 * A NextNode project the developer finished (`GET /api/developers/{id}/shipped-projects/`).
 * An entry is written for every team member when the client gives final
 * approval. The API never returns a confidential project.
 */
export type ShippedProject = {
  project_id: number;
  title: string;
  summary: string;
  role: "lead" | "member";
  tech_stack: Skill[];
  /** When the project was archived after final approval. */
  shipped_at: string;
};

export type ShippedProjects = {
  /** Newest first. */
  results: ShippedProject[];
  /** How many confidential projects are kept off the portfolio; only sent to its owner, otherwise `null`. */
  hidden_confidential_count: number | null;
};

export const SHIPPED_ROLE_LABEL: Record<ShippedProject["role"], string> = {
  lead: "Team Lead",
  member: "Developer",
};
