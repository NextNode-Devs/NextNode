import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getViewer, routeFor } from "@/entities/viewer";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { PageCard } from "@/shared/ui/molecules/page-card";
import { tabOf, TeamsOverview } from "@/widgets/teams-overview";

type Props = { tab: Promise<string | undefined> };

/** `/teams`: the teams you're part of, by kind of project, with the invitations and applications that lead to new ones. */
export function TeamsView({ tab }: Props) {
  return (
    <PageCard>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Teams</h1>
        <p className="text-muted-foreground">
          The teams you&apos;re part of, and the invitations and applications that lead to new ones.
        </p>
      </header>
      <Suspense fallback={<LoadingCards count={3} label="Loading your teams" />}>
        <Teams tab={tab} />
      </Suspense>
    </PageCard>
  );
}

async function Teams({ tab }: Props) {
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in") redirect(`/sign-in?redirect_url=${encodeURIComponent("/teams")}`);
  if (route.kind === "onboarding") redirect("/onboarding");
  if (route.kind === "error") return <LoadError title="We couldn't load your teams" message={route.message} />;
  return <TeamsOverview role={route.viewer.account.role} tab={tabOf(await tab)} />;
}
