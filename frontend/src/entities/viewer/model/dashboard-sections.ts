import type { Role } from "./viewer";

export type SectionId = "my-projects" | "applications" | "invitations" | "portfolio";

export type SectionSpec = {
  id: SectionId;
  title: string;
  /** One line under the section's heading: what the person finds here. */
  description: string;
};

/**
 * Role-aware dashboard sections, each its own page under `/dashboard/<id>` and
 * nested under Dashboard in the app sidebar (conversations sit there too, but
 * link to their own page, `/conversations`). Developers see invitations; clients don't (they invite a Team
 * Lead from a portfolio, #4). Clients find developers from the top bar's
 * Developers, so the sidebar doesn't repeat it. Order follows each role's
 * primary task.
 */
export const SECTIONS: Record<Role, SectionSpec[]> = {
  developer: [
    {
      id: "invitations",
      title: "Invitations",
      description: "Invitations to lead a project or join a team.",
    },
    {
      id: "applications",
      title: "Applications",
      description: "Projects you applied to lead, and teams you asked to join, with their status.",
    },
    {
      id: "my-projects",
      title: "My projects",
      description: "Your project ideas, and the projects you lead or have joined.",
    },
    {
      id: "portfolio",
      title: "Your portfolio",
      description: "Your portfolio, as clients see it in the developer directory.",
    },
  ],
  client: [
    {
      id: "my-projects",
      title: "My projects",
      description: "The projects you've posted, with their status and Team Lead.",
    },
    {
      id: "applications",
      title: "Applications",
      description: "Developers applying to lead your projects, and those you invited.",
    },
  ],
};

export const SECTION_IDS: SectionId[] = ["invitations", "applications", "my-projects", "portfolio"];

/** The section, if this role has it. */
export function sectionFor(role: Role, id: string): SectionSpec | undefined {
  return SECTIONS[role].find((spec) => spec.id === id);
}

export const sectionHref = (id: SectionId) => `/dashboard/${id}`;
