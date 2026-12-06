import { ArrowLeftIcon, LockIcon, SearchXIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getJob } from "@/entities/job";
import { getViewer, routeFor } from "@/entities/viewer";
import { authedServerApi } from "@/shared/api/server-client";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";
import { AppHeader } from "@/widgets/app-header";

import { JobDetail } from "./job-detail";

type Props = { jobId: Promise<string> };

/** `/jobs/[jobId]` (NN-52): one job, with what the viewer can do next. */
export function JobDetailView({ jobId }: Props) {
  return (
    <>
      <AppHeader current="jobs" />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
        <Link
          href="/jobs"
          className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeftIcon className="size-4" aria-hidden /> All jobs
        </Link>
        <Suspense fallback={<LoadingCards count={2} label="Loading the job" />}>
          <JobScreen jobId={jobId} />
        </Suspense>
      </main>
    </>
  );
}

const browse = (
  <Button asChild variant="outline">
    <Link href="/jobs">Browse jobs</Link>
  </Button>
);

async function JobScreen({ jobId }: Props) {
  const raw = await jobId;
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in") redirect(`/sign-in?redirect_url=/jobs/${encodeURIComponent(raw)}`);
  if (route.kind === "onboarding") redirect("/onboarding");
  if (route.kind === "error") return <LoadError title="We couldn't load this job" message={route.message} />;

  const id = /^\d{1,9}$/.test(raw) ? Number(raw) : null;
  const result = id ? await getJob(authedServerApi, id) : null;
  if (!result || (!result.ok && result.error.code === "NOT_FOUND")) {
    return (
      <StateCard
        as="h1"
        icon={<SearchXIcon aria-hidden />}
        title="Job not found"
        message="It may have been taken by another developer, passed its due date, or the link is mistyped."
        action={browse}
      />
    );
  }
  if (!result.ok && result.error.code === "FORBIDDEN") {
    return (
      <StateCard as="h1" icon={<LockIcon aria-hidden />} title="You can't open this job" message={result.error.message} action={browse} />
    );
  }
  if (!result.ok) return <LoadError title="We couldn't load this job" message={result.error.message} />;
  return <JobDetail job={result.data} forClient={route.viewer.account.role === "client"} />;
}
