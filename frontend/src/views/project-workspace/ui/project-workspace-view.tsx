import { ArrowLeftIcon, LockIcon, SearchXIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getProject, KindBadge, StarCount, starCountText, StatusBadge } from "@/entities/project";
import { getViewer, routeFor } from "@/entities/viewer";
import { RealtimeProvider } from "@/shared/api/realtime";
import { authedServerApi } from "@/shared/api/server-client";
import { isAuthConfigured } from "@/shared/config/env.public";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";
import { AppHeader } from "@/widgets/app-header";
import { isInWorkspace, ProjectTabs, type WorkspaceTab } from "@/widgets/project-tabs";
import { WorkspaceHelpCard } from "@/widgets/workspace-help";

import { FeaturesTab } from "./features-tab";
import { MilestonesTab } from "./milestones-tab";
import { ChatTab, DocumentsTab, MembersOnly, UpdatesTab, MeetingsTab } from "./tab-content";
import { TeamTab } from "./team-tab";

type Props = { projectId: Promise<string>; tab: WorkspaceTab };

const TITLE: Record<WorkspaceTab, string> = {
  chat: "Chat",
  documents: "Documents",
  meetings: "Meetings",
  updates: "Updates",
  team: "Team",
  milestones: "Milestones",
  features: "Features",
};

/** `/projects/[id]/{chat,documents,meetings,updates,team,milestones}`: the project's workspace tabs (#92, NN-38, NN-16b). */
export function ProjectWorkspaceView(props: Props) {
  const page = (
    <>
      <AppHeader current="projects" />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
        <Link
          href="/projects"
          className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeftIcon className="size-4" aria-hidden /> All projects
        </Link>
        <Suspense fallback={<LoadingCards count={2} label={`Loading ${TITLE[props.tab].toLowerCase()}`} />}>
          <WorkspaceScreen {...props} />
        </Suspense>
      </main>
    </>
  );
  // One socket for the header's bell and the team chat.
  return isAuthConfigured() ? <RealtimeProvider>{page}</RealtimeProvider> : page;
}

const searchLink = (
  <Button asChild variant="outline">
    <Link href="/projects">Browse projects</Link>
  </Button>
);

async function WorkspaceScreen({ projectId, tab }: Props) {
  const id = await projectId;
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in") redirect(`/sign-in?redirect_url=/projects/${encodeURIComponent(id)}/${tab}`);
  if (route.kind === "onboarding") redirect("/onboarding");
  if (route.kind === "error") {
    return <LoadError title="We couldn't load this project" message={route.message} />;
  }

  const numeric = /^\d+$/.test(id) ? Number(id) : null;
  const result = numeric ? await getProject(authedServerApi, numeric) : null;
  if (!result || (!result.ok && result.error.code === "NOT_FOUND")) {
    return (
      <StateCard
        as="h1"
        icon={<SearchXIcon aria-hidden />}
        title="Project not found"
        message="This link doesn't match a project on NextNode. It may be mistyped."
        action={searchLink}
      />
    );
  }
  if (!result.ok) {
    return result.error.code === "FORBIDDEN" ? (
      <StateCard as="h1" icon={<LockIcon aria-hidden />} title="You can't view this project" message={result.error.message} action={searchLink} />
    ) : (
      <LoadError title="We couldn't load this project" message={result.error.message} />
    );
  }

  const project = result.data;
  const myAccountId = route.viewer.account.id;
  // Read after the request data above, so it is per-request (never prerendered).
  const now = new Date().toISOString();
  const props = { project, myAccountId };

  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <KindBadge kind={project.kind} />
          <StatusBadge status={project.status} />
        </div>
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {project.title}
            <span className="sr-only">: {TITLE[tab]}</span>
          </h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
            <span>
              {project.kind === "client" ? "Posted" : "Proposed"} by {project.owner.display_name}
            </span>
            {/* NN-44: the same count as the Overview; clients star from the Overview. */}
            {project.kind === "developer" ? <StarCount text={starCountText(project)} /> : null}
          </p>
        </div>
      </header>
      <ProjectTabs project={project} current={tab} />
      {!isInWorkspace(project) ? (
        <MembersOnly project={project} viewerRole={route.viewer.account.role} />
      ) : tab === "chat" ? (
        <ChatTab {...props} />
      ) : tab === "documents" ? (
        <DocumentsTab {...props} />
      ) : tab === "meetings" ? (
        <MeetingsTab {...props} now={now} />
      ) : tab === "team" ? (
        <TeamTab project={project} />
      ) : tab === "features" ? (
        <FeaturesTab project={project} />
      ) : tab === "milestones" ? (
        <MilestonesTab project={project} viewerName={route.viewer.account.display_name} />
      ) : (
        <UpdatesTab {...props} now={now} />
      )}
      <WorkspaceHelpCard project={project} />
    </div>
  );
}
