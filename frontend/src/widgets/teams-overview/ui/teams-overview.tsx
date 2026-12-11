import { PlusIcon } from "lucide-react";
import Link from "next/link";

import { getMyLeadCandidacies } from "@/entities/lead-candidacy";
import { getMyProjects } from "@/entities/project";
import { getMyTeamCandidacies } from "@/entities/team";
import type { Role } from "@/entities/viewer";
import { authedServerApi } from "@/shared/api/server-client";
import { LoadError } from "@/shared/ui/load-states";
import { Button } from "@/shared/ui/shadcn/button";

import { splitForClient, splitForDeveloper, TEAMS_TABS, waiting, type TabContent, type TeamsTab } from "../model/split";
import { FindLink, JoinList, LeadList, ListCard, TeamList } from "./team-lists";
import { TeamsTabs } from "./teams-tabs";

/**
 * Every team the viewer is part of, and the ways into new ones. A developer
 * gets three tabs (client projects, developer projects, their own ideas); a
 * client gets their briefs beside the developers applying to lead them.
 */
export async function TeamsOverview({ role, tab }: { role: Role; tab: TeamsTab }) {
  const [projects, lead, join] = await Promise.all([
    getMyProjects(authedServerApi),
    getMyLeadCandidacies(authedServerApi),
    role === "developer" ? getMyTeamCandidacies(authedServerApi) : Promise.resolve({ ok: true as const, data: [] }),
  ]);
  const failed = [projects, lead, join].find((result) => !result.ok);
  if (failed && !failed.ok) return <LoadError title="We couldn't load your teams" message={failed.error.message} />;
  if (!projects.ok || !lead.ok || !join.ok) return null;

  if (role === "client") return <ClientTeams content={splitForClient(projects.data, lead.data)} />;

  const split = splitForDeveloper(projects.data, lead.data, join.data);
  return (
    <TeamsTabs
      initial={tab}
      panels={TEAMS_TABS.map((id) => ({
        tab: id,
        waiting: waiting(split[id]),
        content: <DeveloperTab tab={id} content={split[id]} />,
      }))}
    />
  );
}

function DeveloperTab({ tab, content }: { tab: TeamsTab; content: TabContent }) {
  if (tab === "mine") {
    return (
      <ListCard
        title="Ideas you proposed"
        description="Your own project ideas. You lead each one and pick its team."
        count={content.teams.length}
        empty={
          <>
            <p>You haven&apos;t proposed a project idea yet.</p>
            <Button asChild size="sm">
              <Link href="/projects/new">
                <PlusIcon aria-hidden /> Propose an idea
              </Link>
            </Button>
          </>
        }
      >
        <TeamList items={content.teams} showRole={false} />
      </ListCard>
    );
  }
  const client = tab === "client";
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      <ListCard
        title="Your teams"
        description={client ? "Client projects you lead or joined." : "Other developers' ideas you lead or joined."}
        count={content.teams.length}
        empty={
          <>
            <p>
              {client ? "You aren't on a client project's team yet." : "You aren't on another developer's team yet."}
            </p>
            <FindLink href={client ? "/projects?needs_lead=true" : "/projects?open_spots=true"}>
              {client ? "Find a project to lead" : "Find a team to join"}
            </FindLink>
          </>
        }
      >
        <TeamList items={content.teams} showRole />
      </ListCard>
      {client ? (
        <ListCard
          title="To lead a project"
          description="Clients' invitations to lead, and projects you applied to lead."
          count={content.lead.length}
          empty={<p>No invitations or applications to lead a project yet.</p>}
        >
          <LeadList items={content.lead} role="developer" />
        </ListCard>
      ) : null}
      <ListCard
        title="To join a team"
        description="Invitations and applications to join a team, and the ones for teams you lead."
        count={content.join.length}
        empty={<p>No invitations or applications to join a team here yet.</p>}
      >
        <JoinList items={content.join} />
      </ListCard>
    </div>
  );
}

function ClientTeams({ content }: { content: TabContent }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <ListCard
        title="Your projects"
        description="The projects you posted, with their status and Team Lead."
        count={content.teams.length}
        empty={
          <>
            <p>You haven&apos;t posted a project yet. Post a brief and developers can apply to lead it.</p>
            <Button asChild size="sm">
              <Link href="/projects/new">
                <PlusIcon aria-hidden /> Post a brief
              </Link>
            </Button>
          </>
        }
      >
        <TeamList items={content.teams} showRole={false} />
      </ListCard>
      <ListCard
        title="Team Lead applicants"
        description="Developers applying to lead your projects, and those you invited."
        count={content.lead.length}
        empty={<p>No one has applied yet. Invite a developer to lead from their portfolio in Developers.</p>}
      >
        <LeadList items={content.lead} role="client" />
      </ListCard>
    </div>
  );
}
