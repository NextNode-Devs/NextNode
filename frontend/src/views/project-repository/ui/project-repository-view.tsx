import { ArrowLeftIcon, LockIcon, SearchXIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getProject } from "@/entities/project";
import { getViewer, routeFor } from "@/entities/viewer";
import { authedServerApi } from "@/shared/api/server-client";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";
import { AppHeader } from "@/widgets/app-header";
import { ProjectRepository } from "@/widgets/project-repository";

type Props = { projectId: Promise<string> };

/**
 * `/projects/[id]/repository` (#199): the project's code on GitHub. The
 * repository is in the client's own GitHub account; NextNode keeps access in
 * step with the team. Real, not a prototype.
 */
export function ProjectRepositoryView({ projectId }: Props) {
  return (
    <>
      <AppHeader current="projects" />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
        <Suspense fallback={<LoadingCards count={2} label="Loading the repository" />}>
          <RepositoryScreen projectId={projectId} />
        </Suspense>
      </main>
    </>
  );
}

const projectsLink = (
  <Button asChild variant="outline">
    <Link href="/projects">Browse projects</Link>
  </Button>
);

async function RepositoryScreen({ projectId }: Props) {
  const id = await projectId;
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in") redirect(`/sign-in?redirect_url=/projects/${encodeURIComponent(id)}/repository`);
  if (route.kind === "onboarding") redirect("/onboarding");
  if (route.kind === "error") return <LoadError title="We couldn't load the repository" message={route.message} />;

  const numeric = /^\d+$/.test(id) ? Number(id) : null;
  const result = numeric ? await getProject(authedServerApi, numeric) : null;
  if (!result || (!result.ok && result.error.code === "NOT_FOUND")) {
    return (
      <StateCard as="h1" icon={<SearchXIcon aria-hidden />} title="Project not found" message="This link doesn't match a project on NextNode." action={projectsLink} />
    );
  }
  if (!result.ok) return <LoadError title="We couldn't load the repository" message={result.error.message} />;

  const project = result.data;
  const { is_owner, is_lead, is_member } = project.viewer;
  if (!is_owner && !is_lead && !is_member) {
    return (
      <StateCard
        as="h1"
        icon={<LockIcon aria-hidden />}
        title="The code is private"
        message="Only this project's client and team can see where its code lives."
        action={
          <Button asChild variant="outline">
            <Link href={`/projects/${project.id}`}>Back to the project</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <Link
        href={`/projects/${project.id}`}
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        <ArrowLeftIcon className="size-4" aria-hidden /> {project.title}
      </Link>
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Code and repository</h1>
        <p className="text-muted-foreground">
          {is_owner
            ? "Your project's code lives in your own GitHub account. The team gets access only after accepting the NDA, and loses it when they leave."
            : "Where the project's code lives, your access to it, and what GitHub reports."}
        </p>
      </header>
      <ProjectRepository projectId={String(project.id)} />
    </div>
  );
}
