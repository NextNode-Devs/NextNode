import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";

import { jobHref, type Job } from "../model/job";
import { JobSkills, JobStatusBadge, JobTimeline } from "./job-bits";

const MAX_SKILLS_SHOWN = 5;

/** A job in a list. The whole card is one link to the job. */
export function JobCard({ job, forClient }: { job: Job; forClient: boolean }) {
  const shown = job.skills.slice(0, MAX_SKILLS_SHOWN);
  const more = job.skills.length - shown.length;
  return (
    <Card className="relative h-full gap-3 transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/40">
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="min-w-0 text-base">
            <h3 className="break-words">
              <Link href={jobHref(job.id)} className="outline-none after:absolute after:inset-0 after:content-['']">
                {job.title}
              </Link>
            </h3>
          </CardTitle>
          <JobStatusBadge status={job.status} forClient={forClient} />
        </div>
        <CardDescription className="line-clamp-3 whitespace-pre-line">{job.description}</CardDescription>
      </CardHeader>
      <CardContent className="mt-auto space-y-3">
        <JobSkills skills={shown} label={`Skills for ${job.title}`} />
        {more > 0 ? <p className="text-xs text-muted-foreground">+{more} more skills</p> : null}
        <JobTimeline start={job.start_date} due={job.due_date} />
        {!forClient ? <p className="text-xs text-muted-foreground">Posted by {job.client.display_name}</p> : null}
      </CardContent>
    </Card>
  );
}
