import { CalendarIcon } from "lucide-react";

import { formatCalendarDate } from "@/shared/lib/format-date";
import { PrototypeBadge } from "@/shared/ui/molecules/prototype-badge";
import { Badge } from "@/shared/ui/shadcn/badge";

import { jobStatusLabel, type JobSkill, type JobStatus } from "../model/job";

/** The status in words. Open stands out; finished and expired ones step back. */
export function JobStatusBadge({ status, forClient }: { status: JobStatus; forClient: boolean }) {
  const quiet = status === "expired" || status === "approved";
  return (
    <Badge
      variant={quiet ? "secondary" : "outline"}
      className={status === "open" ? "border-success/40 text-success" : undefined}
    >
      {jobStatusLabel(status, forClient)}
    </Badge>
  );
}

export function JobSkills({ skills, label = "Skills required" }: { skills: JobSkill[]; label?: string }) {
  if (!skills.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={label}>
      {skills.map((skill) => (
        <li key={skill.key}>
          <Badge variant="secondary">{skill.label}</Badge>
        </li>
      ))}
    </ul>
  );
}

/** "Dec 7, 2026 – Dec 20, 2026": the proposed timeline. */
export function JobTimeline({ start, due }: { start: string; due: string }) {
  return (
    <p className="inline-flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
      <CalendarIcon className="size-4 shrink-0" aria-hidden />
      <span>
        <span className="sr-only">Timeline: </span>
        {formatCalendarDate(start)} – {formatCalendarDate(due)}
      </span>
    </p>
  );
}

/** Paying the developer is built later (A11): nothing is held or paid out yet. */
export function JobPaymentNote() {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <PrototypeBadge label="Planned" />
      Paying the developer for a job is planned. NextNode doesn&apos;t hold or pay out any money yet.
    </p>
  );
}
