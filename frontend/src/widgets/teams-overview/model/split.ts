import type { MyLeadCandidacy } from "@/entities/lead-candidacy";
import type { MyProject } from "@/entities/project";
import type { MyTeamCandidacy } from "@/entities/team";

export type TeamsTab = "client" | "developer" | "mine";

export const TEAMS_TABS: TeamsTab[] = ["client", "developer", "mine"];

export const TAB_LABEL: Record<TeamsTab, string> = {
  client: "Client projects",
  developer: "Developer projects",
  mine: "My projects",
};

/** What one tab lists: the teams themselves, then the ways in (Hire Lead, then Hire Devs). */
export type TabContent = { teams: MyProject[]; lead: MyLeadCandidacy[]; join: MyTeamCandidacy[] };

export type TeamsSplit = Record<TeamsTab, TabContent>;

const LEAD_ORDER: Record<MyLeadCandidacy["status"], number> = {
  invited: 0,
  candidate: 0,
  hired: 1,
  declined: 2,
  withdrawn: 2,
  closed: 2,
};

const openFirst = <T>(items: T[], rank: (item: T) => number) => [...items].sort((a, b) => rank(a) - rank(b));

/**
 * A developer's teams and candidacies, filed by tab. Client projects: the
 * client teams they lead or joined, invitations and applications to lead a
 * client project (Hire Lead, client projects only), and to join a client
 * project's team. Developer projects: other developers' ideas they lead or
 * joined, and requests to join those teams. My projects: the ideas they
 * proposed themselves. Open items come first in each list.
 */
export function splitForDeveloper(projects: MyProject[], lead: MyLeadCandidacy[], join: MyTeamCandidacy[]): TeamsSplit {
  const joined = (kind: "client" | "developer") =>
    projects.filter((p) => p.my_role !== "owner" && p.project.kind === kind);
  const joinFor = (kind: "client" | "developer") =>
    openFirst(
      join.filter((c) => c.project_kind === kind),
      (c) => (c.status === "pending" ? 0 : 1),
    );
  return {
    client: { teams: joined("client"), lead: openFirst(lead, (c) => LEAD_ORDER[c.status]), join: joinFor("client") },
    developer: { teams: joined("developer"), lead: [], join: joinFor("developer") },
    mine: { teams: projects.filter((p) => p.my_role === "owner"), lead: [], join: [] },
  };
}

/** A client's briefs and the developers applying to (or invited to) lead them. */
export function splitForClient(projects: MyProject[], lead: MyLeadCandidacy[]): TabContent {
  return { teams: projects, lead: openFirst(lead, (c) => LEAD_ORDER[c.status]), join: [] };
}

/** How many items in a tab are waiting on the viewer, for the tab's count. */
export function waiting(content: TabContent): number {
  const lead = content.lead.filter((c) => c.status === "invited").length;
  const join = content.join.filter((c) => c.status === "pending" && c.actions.accept).length;
  return lead + join;
}

/** The tab a `?tab=` value names, or the first. */
export const tabOf = (value: string | undefined): TeamsTab =>
  TEAMS_TABS.includes(value as TeamsTab) ? (value as TeamsTab) : "client";
