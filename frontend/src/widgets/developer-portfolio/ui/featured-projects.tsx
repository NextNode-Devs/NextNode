import { ExternalLinkIcon, EyeOffIcon, FolderGit2Icon, RocketIcon } from "lucide-react";
import type { ReactNode } from "react";

import { SHIPPED_ROLE_LABEL, type ProjectLink, type ShippedProject } from "@/entities/developer";
import { formatMonthYear } from "@/shared/lib/format-date";
import { Badge } from "@/shared/ui/shadcn/badge";

import { isWebLink, linkLabel, type PortfolioData } from "../model/portfolio-data";
import { EmptyNote } from "./portfolio-section";

type Props = Pick<PortfolioData, "shipped" | "isOwner"> & {
  projects: ProjectLink[];
  /** The repository link's words. Pages anyone may open say "Code" (B7 client wording). */
  codeLinkLabel: string;
};

/**
 * NextNode projects the developer shipped come first, marked as such, then the
 * projects they added themselves. Every card has the same shape so the two read
 * as one body of work.
 */
export function FeaturedProjects({ shipped, isOwner, projects, codeLinkLabel }: Props) {
  const nextnode = shipped?.ok ? shipped.data.results : [];
  const hidden = shipped?.ok ? (shipped.data.hidden_confidential_count ?? 0) : 0;
  const nothing = nextnode.length === 0 && projects.length === 0;

  return (
    <div className="space-y-4">
      {shipped && !shipped.ok ? (
        <p role="alert" className="text-sm text-destructive">
          We couldn&apos;t load the NextNode projects. {shipped.message}
        </p>
      ) : null}
      {nothing ? (
        <EmptyNote>
          {isOwner
            ? "No projects yet. Add your own on the edit page; NextNode projects appear here when a client gives final approval."
            : "No projects added yet."}
        </EmptyNote>
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {nextnode.map((p) => (
            <li key={`nn-${p.project_id}`} className="flex">
              <ShippedCard project={p} />
            </li>
          ))}
          {projects.map((p, i) => (
            <li key={`own-${i}`} className="flex">
              <OwnCard project={p} codeLinkLabel={codeLinkLabel} />
            </li>
          ))}
        </ul>
      )}
      {isOwner && hidden > 0 ? (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <EyeOffIcon aria-hidden className="mt-px size-3.5 shrink-0" />
          {hidden === 1
            ? "1 confidential project is kept off your portfolio. Only you see this note."
            : `${hidden} confidential projects are kept off your portfolio. Only you see this note.`}
        </p>
      ) : null}
    </div>
  );
}

function ShippedCard({ project }: { project: ShippedProject }) {
  return (
    <ProjectCard
      cover={
        <>
          <RocketIcon aria-hidden className="size-4 text-highlight" />
          <span className="font-medium text-highlight">Built on NextNode</span>
        </>
      }
      title={project.title}
      role={SHIPPED_ROLE_LABEL[project.role]}
      description={project.summary}
      tags={project.tech_stack.map((s) => s.label)}
      footer={
        <p className="text-xs text-muted-foreground">
          Shipped <time dateTime={project.shipped_at}>{formatMonthYear(project.shipped_at)}</time>, approved by the
          client
        </p>
      }
      highlighted
    />
  );
}

function OwnCard({ project, codeLinkLabel }: { project: ProjectLink; codeLinkLabel: string }) {
  return (
    <ProjectCard
      cover={
        <>
          <FolderGit2Icon aria-hidden className="size-4 text-muted-foreground" />
          <span className="truncate text-muted-foreground">{linkLabel(project.repository_url)}</span>
        </>
      }
      title={project.title}
      role={project.role || null}
      description={project.description}
      footer={
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <OutLink href={project.repository_url} icon={<FolderGit2Icon aria-hidden />}>
            {codeLinkLabel}
          </OutLink>
          <OutLink href={project.demo_url} icon={<ExternalLinkIcon aria-hidden />}>
            Live demo
          </OutLink>
        </div>
      }
    />
  );
}

type CardProps = {
  cover: ReactNode;
  title: string;
  role: string | null;
  description: string;
  tags?: string[];
  footer: ReactNode;
  highlighted?: boolean;
};

function ProjectCard({ cover, title, role, description, tags = [], footer, highlighted }: CardProps) {
  return (
    <article className="flex w-full flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-foreground/20">
      <div
        className={
          highlighted
            ? "flex h-12 items-center gap-2 border-b bg-highlight/5 px-4 text-xs"
            : "flex h-12 items-center gap-2 border-b bg-muted/50 px-4 text-xs"
        }
      >
        {cover}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <h3 className="font-semibold break-words">{title}</h3>
          {role ? <p className="text-sm text-muted-foreground">Role: {role}</p> : null}
        </div>
        {description ? <p className="text-sm break-words">{description}</p> : null}
        {tags.length ? (
          <ul aria-label="Technologies" className="flex flex-wrap gap-1">
            {tags.map((tag) => (
              <li key={tag}>
                <Badge variant="secondary">{tag}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-auto pt-1">{footer}</div>
      </div>
    </article>
  );
}

/** An external link: new tab, no referrer or opener, says where it goes. Nothing for a non-web link. */
export function OutLink({ href, icon, children }: { href: string | null; icon: ReactNode; children: ReactNode }) {
  if (!isWebLink(href)) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="inline-flex max-w-full items-center gap-1.5 font-medium underline-offset-4 hover:underline [&_svg]:size-4 [&_svg]:shrink-0"
    >
      {icon}
      <span className="truncate">{children}</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
