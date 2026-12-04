import { FolderOpenIcon, LockIcon, MegaphoneIcon } from "lucide-react";
import Link from "next/link";

import { PROJECT_ROLE_LABEL, projectHref, ProjectRoleBadge, StatusBadge, type AttentionItem } from "@/entities/project";
import { UPDATE_AUTHOR_ROLE_LABEL } from "@/entities/project-update";
import { formatMessageTime } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/shadcn/button";

import { clientNextStep } from "../model/next-step";
import type { OverviewProject, RoleFilter } from "../model/overview";
import { NextStepLine } from "./next-step-line";
import { ProjectProgress } from "./project-progress";

type Props = { projects: OverviewProject[]; attention: AttentionItem[]; filter: RoleFilter };

/** Every project with the viewer's role on it, what a client does next, its progress and its latest update. */
export function ProjectRows({ projects, attention, filter }: Props) {
  if (projects.length === 0) {
    return (
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <FolderOpenIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        {filter === "all"
          ? "No projects yet. Projects you post, lead or join will appear here."
          : `No projects where you're ${PROJECT_ROLE_LABEL[filter]}.`}
      </p>
    );
  }
  return (
    <ul aria-label="Your projects" className="divide-y rounded-lg border">
      {projects.map((item) => (
        <li key={item.project.id} className="space-y-3 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="min-w-0 text-sm font-medium break-words">{item.project.title}</p>
            <span className="flex flex-wrap gap-1.5">
              <ProjectRoleBadge role={item.role} />
              <StatusBadge status={item.project.status} />
            </span>
          </div>
          {item.has_access ? <Accessible item={item} attention={attention} /> : <NoAccess />}
        </li>
      ))}
    </ul>
  );
}

function Accessible({ item, attention }: { item: OverviewProject; attention: AttentionItem[] }) {
  const { project, progress, latest_update: update } = item;
  return (
    <>
      {item.role === "client" ? <NextStepLine step={clientNextStep(item, attention)} projectTitle={project.title} /> : null}
      {progress ? (
        <ProjectProgress progress={progress} role={item.role} status={project.status} projectTitle={project.title} />
      ) : null}
      {update ? (
        <p className="flex items-start gap-2 text-sm">
          <MegaphoneIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0">
            <span className="sr-only">Latest update: </span>
            <span className="line-clamp-2 break-words">{update.body}</span>
            <span className="block text-xs text-muted-foreground">
              {update.author.display_name} ({UPDATE_AUTHOR_ROLE_LABEL[update.author.role]}) · {formatMessageTime(update.created_at)}
            </span>
          </span>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">No updates yet.</p>
      )}
      <Button asChild size="sm" variant="outline">
        <Link href={projectHref(project.id)} aria-label={`Open project: ${project.title}`}>
          Open project
        </Link>
      </Button>
    </>
  );
}

/** Permission denied: whoever leaves a team loses access straight away (stakeholder Q2). */
function NoAccess() {
  return (
    <p className="flex items-start gap-2 text-sm text-muted-foreground">
      <LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      You&apos;re no longer on this team, so its chat, files and updates are closed to you.
    </p>
  );
}
