import { CircleCheckIcon, ClockIcon, FileArchiveIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { formatBytes, JobPaymentNote, JobSkills, JobStatusBadge, JobTimeline, type Job } from "@/entities/job";
import { ApproveJobButton } from "@/features/approve-job";
import { DownloadJobFiles } from "@/features/download-job-files";
import { SubmitJobWork } from "@/features/submit-job-work";
import { TakeJobButton } from "@/features/take-job";
import { formatMessageTime } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";

type Props = { job: Job; forClient: boolean };

/** A job and, below it, the one next step for whoever is looking. */
export function JobDetail({ job, forClient }: Props) {
  return (
    <article className="space-y-6">
      <header className="space-y-2">
        <JobStatusBadge status={job.status} forClient={forClient} />
        <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-3xl">{job.title}</h1>
        <p className="text-sm text-muted-foreground">
          {job.viewer.is_owner ? "You posted this job" : `Posted by ${job.client.display_name}`}
          {job.created_at ? ` on ${formatMessageTime(job.created_at)} ET` : ""}
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-base font-semibold">What to do</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-line break-words">{job.description}</p>
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>
              <h2 className="text-base font-semibold">Details</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <h3 className="font-medium">Proposed timeline</h3>
              <JobTimeline start={job.start_date} due={job.due_date} />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-medium">Skills required</h3>
              <JobSkills skills={job.skills} />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-medium">Developer</h3>
              <p className="text-muted-foreground">
                {job.taken_by ? (job.viewer.is_taker ? "You" : job.taken_by.display_name) : "Nobody has taken it yet."}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <NextStep job={job} forClient={forClient} />
      <JobPaymentNote />
    </article>
  );
}

function StepCard({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base font-semibold">{title}</h2>
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      {children ? <CardContent className="space-y-4 text-sm">{children}</CardContent> : null}
    </Card>
  );
}

function NextStep({ job, forClient }: Props) {
  const { viewer, submission } = job;
  if (viewer.can_take) {
    return (
      <StepCard title="Interested?" description="Only one developer can take a job. Once it's yours, nobody else can take it.">
        <TakeJobButton jobId={job.id} dueDate={job.due_date} />
      </StepCard>
    );
  }
  if (viewer.can_submit) {
    return (
      <StepCard title="Submit your work" description="Send the client your code when the job is done.">
        <SubmitJobWork jobId={job.id} />
      </StepCard>
    );
  }
  if (submission && (viewer.is_owner || viewer.is_taker)) {
    const developer = job.taken_by?.display_name ?? "The developer";
    return (
      <StepCard
        title={forClient ? "Code files" : "Your submitted work"}
        description={
          job.status === "approved"
            ? `Approved${job.approved_at ? ` on ${formatMessageTime(job.approved_at)} ET` : ""}.`
            : forClient
              ? `${developer} sent the code. Download it, check it, then approve it.`
              : "Waiting for the client to approve it."
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <div className="flex min-w-0 items-center gap-2">
            <FileArchiveIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0">
              <p className="truncate font-medium">{submission.filename}</p>
              <p className="text-xs text-muted-foreground">
                ZIP · {formatBytes(submission.size_bytes)}
                {submission.submitted_at ? ` · ${formatMessageTime(submission.submitted_at)} ET` : ""}
              </p>
            </div>
          </div>
          <DownloadJobFiles jobId={job.id} filename={submission.filename} />
        </div>
        {submission.note ? (
          <div className="space-y-1">
            <h3 className="font-medium">{forClient ? `Note from ${developer}` : "Your note"}</h3>
            <p className="whitespace-pre-line break-words text-muted-foreground">{submission.note}</p>
          </div>
        ) : null}
        {viewer.can_approve ? <ApproveJobButton jobId={job.id} developerName={developer} /> : null}
        {job.status === "approved" ? (
          <p className="flex items-center gap-1.5 text-success">
            <CircleCheckIcon className="size-4" aria-hidden /> This job is finished.
          </p>
        ) : null}
      </StepCard>
    );
  }
  if (viewer.is_owner && job.status === "expired") {
    return (
      <StepCard
        title="This job expired"
        description="No developer took it before its due date, so developers no longer see it. Post it again with new dates if you still need it."
      >
        <Button asChild variant="outline">
          <Link href="/jobs/new">Post a new job</Link>
        </Button>
      </StepCard>
    );
  }
  if (viewer.is_owner && job.status === "open") {
    return <StepCard title="Waiting for a developer" description="Developers can see this job and take it until its due date." />;
  }
  if (viewer.is_owner && job.status === "taken") {
    return (
      <StepCard
        title={`${job.taken_by?.display_name ?? "A developer"} is working on it`}
        description={`They took it${job.taken_at ? ` on ${formatMessageTime(job.taken_at)} ET` : ""}. You'll see the code files here when they submit.`}
      />
    );
  }
  return (
    <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
      <ClockIcon className="size-4" aria-hidden /> Nothing to do here right now.
    </p>
  );
}
