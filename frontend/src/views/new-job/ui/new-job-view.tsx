import { ArrowLeftIcon, LockIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getViewer, routeFor } from "@/entities/viewer";
import { PostJobForm } from "@/features/post-job";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { PageCard } from "@/shared/ui/molecules/page-card";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";

/** `/jobs/new` (NN-52): a client posts a job. */
export function NewJobView() {
  return (
    <>
      <PageCard width="narrow">
        <Link
          href="/jobs"
          className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeftIcon className="size-4" aria-hidden /> Your jobs
        </Link>
        <Suspense fallback={<LoadingCards count={2} label="Loading the form" />}>
          <NewJobScreen />
        </Suspense>
      </PageCard>
    </>
  );
}

async function NewJobScreen() {
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in") redirect("/sign-in?redirect_url=/jobs/new");
  if (route.kind === "onboarding") redirect("/onboarding");
  if (route.kind === "error") return <LoadError title="We couldn't open the form" message={route.message} />;
  if (route.viewer.account.role !== "client") {
    return (
      <StateCard
        as="h1"
        icon={<LockIcon aria-hidden />}
        title="Only clients post jobs"
        message="You're signed in as a developer. Browse the open jobs and take one instead."
        action={
          <Button asChild variant="outline">
            <Link href="/jobs">Browse jobs</Link>
          </Button>
        }
      />
    );
  }
  return (
    <>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Post a job</h1>
        <p className="text-muted-foreground">
          One developer takes it, does the work and sends you the code. A job lasts at most one month.
        </p>
      </header>
      <PostJobForm />
    </>
  );
}
