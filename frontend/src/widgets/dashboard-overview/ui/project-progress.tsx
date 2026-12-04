import type { ProjectRole, ProjectStatus } from "@/entities/project";
import { formatCalendarDate } from "@/shared/lib/format-date";
import { formatMoney } from "@/shared/lib/format-money";

import { milestoneStatusText, percentDone, type ProjectProgress as Progress } from "../model/overview";

const CURRENCY = "CAD"; // every NextNode payment

type Props = { progress: Progress; role: ProjectRole; status: ProjectStatus; projectTitle: string };

/** Milestones done of the total, what's due next, and how much of the total is paid. */
export function ProjectProgress({ progress, role, status, projectTitle }: Props) {
  const { milestones_done: done, milestones_total: total, next_milestone: next } = progress;
  const summary = `${done} of ${total} milestones done`;
  return (
    <div className="space-y-1.5 text-sm">
      <p className="font-medium tabular-nums">{summary}</p>
      <div
        role="progressbar"
        aria-label={`Progress on ${projectTitle}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percentDone(progress)}
        aria-valuetext={summary}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${percentDone(progress)}%` }} />
      </div>
      <p className="break-words text-muted-foreground">
        {status === "Closed"
          ? "This project was cancelled, so nothing more is due."
          : next
            ? `Next: ${next.title} (milestone ${next.sequence}), due ${formatCalendarDate(next.due_date)}. ${milestoneStatusText(next.status, role)}.`
            : "Every milestone is approved."}
      </p>
      <p className="text-muted-foreground tabular-nums">
        <span className="whitespace-nowrap">Paid: {formatMoney(progress.paid_cents, CURRENCY)}</span>{" "}
        <span className="whitespace-nowrap">of {formatMoney(progress.total_cents, CURRENCY)} total</span>
      </p>
    </div>
  );
}
