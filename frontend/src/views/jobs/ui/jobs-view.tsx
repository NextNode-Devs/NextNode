import { BriefcaseIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { JobCard, listJobs, listTakenJobs, type Job } from "@/entities/job";
import { getViewer, routeFor } from "@/entities/viewer";
import { authedServerApi } from "@/shared/api/server-client";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";
import { AppHeader } from "@/widgets/app-header";

/** `/jobs` (NN-52): clients see the jobs they posted; developers see open jobs and the ones they took. */
export function JobsView() {
  return (
    <>
      <AppHeader current="jobs" />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
        <Suspense fallback={<LoadingCards count={4} label="Loading jobs" />}>
          <JobsScreen />
        </Suspense>
      </main>
    </>
  );
}

function JobList({ jobs, forClient, label }: { jobs: Job[]; forClient: boolean; label: string }) {
  return (
    <ul aria-label={label} className="grid gap-4 sm:grid-cols-2">
      {jobs.map((job) => (
        <li key={job.id}>
          <JobCard job={job} forClient={forClient} />
        </li>
      ))}
    </ul>
  );
}

const postJobLink = (
  <Button asChild>
    <Link href="/jobs/new">
      <PlusIcon aria-hidden /> Post a job
    </Link>
  </Button>
);

async function JobsScreen() {
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in") redirect("/sign-in?redirect_url=/jobs");
  if (route.kind === "onboarding") redirect("/onboarding");
  if (route.kind === "error") return <LoadError title="We couldn't load jobs" message={route.message} />;

  if (route.viewer.account.role === "client") {
    const result = await listJobs(authedServerApi);
    return (
      <>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Your jobs</h1>
            <p className="text-muted-foreground">Small tasks a developer can finish within a month.</p>
          </div>
          {postJobLink}
        </header>
        {!result.ok ? (
          <LoadError title="We couldn't load your jobs" message={result.error.message} />
        ) : result.data.length ? (
          <JobList jobs={result.data} forClient label="Jobs you posted" />
        ) : (
          <StateCard
            icon={<BriefcaseIcon aria-hidden />}
            title="You haven't posted a job yet"
            message="Post a small task, like a bug fix or a new page. A developer takes it and sends you the code."
            action={postJobLink}
          />
        )}
      </>
    );
  }

  const [feed, taken] = await Promise.all([listJobs(authedServerApi), listTakenJobs(authedServerApi)]);
  return (
    <>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Jobs</h1>
        <p className="text-muted-foreground">Small tasks from clients. Take one, finish it, and send the code.</p>
      </header>
      {taken.ok && taken.data.length ? (
        <section aria-labelledby="taken-jobs" className="space-y-3">
          <h2 id="taken-jobs" className="text-lg font-semibold">
            Jobs you took
          </h2>
          <JobList jobs={taken.data} forClient={false} label="Jobs you took" />
        </section>
      ) : null}
      {!taken.ok ? <LoadError title="We couldn't load the jobs you took" message={taken.error.message} /> : null}
      <section aria-labelledby="open-jobs" className="space-y-3">
        <h2 id="open-jobs" className="text-lg font-semibold">
          Open jobs
        </h2>
        {!feed.ok ? (
          <LoadError title="We couldn't load open jobs" message={feed.error.message} />
        ) : feed.data.length ? (
          <JobList jobs={feed.data} forClient={false} label="Open jobs" />
        ) : (
          <StateCard
            icon={<BriefcaseIcon aria-hidden />}
            title="No open jobs right now"
            message="Clients post small tasks here. Check back soon."
          />
        )}
      </section>
    </>
  );
}
