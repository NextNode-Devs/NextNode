import Link from "next/link";
import { Suspense } from "react";

import { getViewer, routeFor } from "@/entities/viewer";
import { Button } from "@/shared/ui/shadcn/button";
import { AppHeader } from "@/widgets/app-header";
import { CORE_STEPS, GuideNote, GuideTerm, GuideTitle, OPTIONAL_STEPS, StepMarker, type GuideStep } from "@/widgets/client-guide";

/** `/guide`: "How NextNode works" as one page (NN-50), the same steps as the dashboard's slideshow. */
export function ClientGuideView() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">How NextNode works</h1>
          <p className="leading-relaxed text-muted-foreground">
            With NextNode, you can have your project built by a dedicated team of developers. Here&apos;s how a
            project works, from your first post to the finished product, in four steps.
          </p>
        </header>
        <ol className="flex flex-col gap-7">
          {CORE_STEPS.map((step, i) => (
            <Step key={step.id} step={step} number={i + 1} />
          ))}
          {OPTIONAL_STEPS.map((step) => (
            <Step key={step.id} step={step} number={null} />
          ))}
        </ol>
        <div className="flex flex-wrap gap-2.5 border-t pt-4">
          <Suspense fallback={null}>
            <PostBriefLink />
          </Suspense>
          <Button asChild variant="outline">
            <Link href="/dashboard">Back to the dashboard</Link>
          </Button>
        </div>
      </main>
    </>
  );
}

function Step({ step, number }: { step: GuideStep; number: number | null }) {
  return (
    <li className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-4">
      <StepMarker number={number} />
      <section aria-labelledby={`guide-${step.id}`} className="flex flex-col gap-2.5">
        <GuideTitle step={step} id={`guide-${step.id}`} />
        <p className="text-[15px] leading-relaxed text-foreground/85">{step.body}</p>
        {step.note ? <GuideNote note={step.note} /> : null}
        {step.term ? <GuideTerm term={step.term} labelled={false} /> : null}
      </section>
    </li>
  );
}

/** Only clients post briefs. */
async function PostBriefLink() {
  const route = routeFor(await getViewer());
  if (route.kind !== "dashboard" || route.viewer.account.role !== "client") return null;
  return (
    <Button asChild>
      <Link href="/projects/new">Post a brief</Link>
    </Button>
  );
}
