import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { LEAD_STATUS_TAG, leadChatHref, type MyLeadCandidacy } from "@/entities/lead-candidacy";
import { projectHref, StatusBadge, type MyProject } from "@/entities/project";
import { CANDIDACY_STATUS_TAG, candidacyHref, type MyTeamCandidacy } from "@/entities/team";
import type { Role } from "@/entities/viewer";
import { Badge } from "@/shared/ui/shadcn/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";

const ROLE_BADGE: Record<MyProject["my_role"], string> = { owner: "Yours", lead: "Team Lead", member: "Member" };

const ROW =
  "flex items-center justify-between gap-3 p-3 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** One list in a card, with its count and a sentence (and a way in) when it's empty. */
export function ListCard({
  title,
  description,
  count,
  empty,
  children,
}: {
  title: string;
  description: string;
  count: number;
  empty: ReactNode;
  children: ReactNode;
}) {
  const id = `teams-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <Card className="min-w-0" role="region" aria-labelledby={id}>
      <CardHeader>
        <CardTitle>
          <h2 className="flex items-center gap-2 text-base">
            <span id={id}>{title}</span>
            <Badge variant="secondary">{count}</Badge>
          </h2>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {count === 0 ? <div className="space-y-3 text-sm text-muted-foreground">{empty}</div> : children}
      </CardContent>
    </Card>
  );
}

export function TeamList({ items, showRole }: { items: MyProject[]; showRole: boolean }) {
  return (
    <ul className="divide-y rounded-lg border">
      {items.map(({ project, my_role }) => (
        <li key={project.id}>
          <Link href={projectHref(project.id)} className={ROW}>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{project.title}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {project.lead
                  ? `Team Lead: ${project.lead.display_name}`
                  : project.needs_lead
                    ? "Needs a Team Lead"
                    : ""}
              </span>
            </span>
            <span className="flex shrink-0 gap-1.5">
              {showRole ? <Badge variant="secondary">{ROLE_BADGE[my_role]}</Badge> : null}
              <StatusBadge status={project.status} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function LeadList({ items, role }: { items: MyLeadCandidacy[]; role: Role }) {
  return (
    <ul className="divide-y rounded-lg border">
      {items.map((item) => (
        <li key={item.candidacy_id}>
          <Link href={leadChatHref(item.project_id, item.candidacy_id)} className={ROW}>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">
                {role === "client" ? item.developer_name : item.project_title}
              </span>
              <span className="block truncate text-xs text-muted-foreground">{leadLine(item, role)}</span>
            </span>
            <Badge variant={leadNeedsYou(item, role) ? "default" : "secondary"}>{LEAD_STATUS_TAG[item.status]}</Badge>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function JoinList({ items }: { items: MyTeamCandidacy[] }) {
  return (
    <ul className="divide-y rounded-lg border">
      {items.map((item) => (
        <li key={item.candidacy_id}>
          <Link href={candidacyHref(item)} className={ROW}>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">
                {item.my_part === "lead" ? item.developer_name : item.project_title}
              </span>
              <span className="block truncate text-xs text-muted-foreground">{joinLine(item)}</span>
            </span>
            <Badge variant={item.actions.accept ? "default" : "secondary"}>{CANDIDACY_STATUS_TAG[item.status]}</Badge>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function FindLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
    >
      {children} <ArrowRightIcon className="size-4" aria-hidden />
    </Link>
  );
}

function leadLine(item: MyLeadCandidacy, role: Role): string {
  if (role === "client") {
    return `${item.kind === "application" ? "Applied to lead" : "You invited them to lead"} ${item.project_title}`;
  }
  return item.kind === "invitation"
    ? `Invited to lead by ${item.client_name}`
    : `You applied to lead · Client: ${item.client_name}`;
}

function leadNeedsYou(item: MyLeadCandidacy, role: Role): boolean {
  return role === "developer" ? item.status === "invited" : item.status === "candidate";
}

function joinLine(item: MyTeamCandidacy): string {
  if (item.my_part === "lead") {
    return `${item.kind === "application" ? "Applied to join" : "You invited them to"} ${item.project_title}`;
  }
  return item.kind === "invitation"
    ? `Invited to join by ${item.lead_name}`
    : `You applied to join · Team Lead: ${item.lead_name}`;
}
