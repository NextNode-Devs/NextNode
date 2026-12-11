import { QuoteIcon } from "lucide-react";

import type { TeamLeadReference } from "@/entities/rating";
import { formatMonthYear } from "@/shared/lib/format-date";

import { initialsOf, type Loaded } from "../model/portfolio-data";
import { EmptyNote } from "./portfolio-section";

/** What Team Leads wrote when rating the developer after a completed project. */
export function ReferencesSection({
  references,
  isOwner,
}: {
  references: Loaded<TeamLeadReference[]>;
  isOwner?: boolean;
}) {
  if (!references.ok) {
    return (
      <p role="alert" className="text-sm text-destructive">
        We couldn&apos;t load the references. {references.message}
      </p>
    );
  }
  if (!references.data.length) {
    return (
      <EmptyNote>
        {isOwner
          ? "No references yet. Your Team Lead can write one when they rate you after a project."
          : "No Team Lead references yet."}
      </EmptyNote>
    );
  }
  return (
    <ul className="divide-y">
      {references.data.map((r) => (
        <li key={r.id} className="py-4 first:pt-0 last:pb-0">
          <figure className="space-y-3">
            <blockquote className="flex gap-2 text-sm">
              <QuoteIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <p className="break-words">{r.body}</p>
            </blockquote>
            <figcaption className="flex items-center gap-3 pl-6">
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold"
              >
                {initialsOf(r.lead_name)}
              </span>
              <span className="text-xs text-muted-foreground">
                <span className="block text-sm font-medium text-foreground">{r.lead_name}</span>
                Team Lead on {r.project_title} · <time dateTime={r.written_at}>{formatMonthYear(r.written_at)}</time>
              </span>
            </figcaption>
          </figure>
        </li>
      ))}
    </ul>
  );
}
