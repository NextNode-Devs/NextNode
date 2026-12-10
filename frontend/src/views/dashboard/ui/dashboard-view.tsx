import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getMyProjects } from "@/entities/project";
import { ROLE_LABEL } from "@/entities/viewer";
import { authedServerApi } from "@/shared/api/server-client";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { Badge } from "@/shared/ui/shadcn/badge";
import { ClientGuideButton } from "@/widgets/client-guide";
import { DashboardOverview, getDashboard } from "@/widgets/dashboard-overview";
import { DashboardPage } from "@/widgets/dashboard-shell";

import { loadAccount } from "../model/load-account";

/** The dashboard's home (`/dashboard`): a welcome and "Everything in one place". */
export function DashboardView() {
  return (
    <Suspense fallback={<LoadingCards count={2} label="Loading your dashboard" />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  const loaded = await loadAccount("/dashboard");
  if (!loaded.ok) {
    return (
      <>
        <h1 className="sr-only">Dashboard</h1>
        <LoadError title="We couldn't load your dashboard" message={loaded.message} />
      </>
    );
  }
  const { account } = loaded;
  return (
    <DashboardPage
      banner
      title={`Welcome, ${account.display_name}`}
      description={
        <span className="mt-1 flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{ROLE_LABEL[account.role]}</Badge>
          Your projects and messages at a glance: every team is under Teams, every chat in the chat bubble.
        </span>
      }
      action={
        account.role === "client" ? (
          <Suspense fallback={<ClientGuideButton accountId={account.id} autoOpen={false} />}>
            <ClientGuide accountId={account.id} />
          </Suspense>
        ) : null
      }
    >
      <Suspense fallback={<LoadingCards count={2} label="Loading your overview" />}>
        <Summary accountRole={account.role} />
      </Suspense>
    </DashboardPage>
  );
}

async function Summary({ accountRole }: { accountRole: "developer" | "client" }) {
  const result = await getDashboard(authedServerApi);
  if (!result.ok && result.error.code === "UNAUTHENTICATED") redirect("/sign-in?redirect_url=/dashboard");
  return <DashboardOverview accountRole={accountRole} result={result} />;
}

/** NN-50: the guide opens by itself once for a client with no projects yet. */
async function ClientGuide({ accountId }: { accountId: number }) {
  const mine = await getMyProjects(authedServerApi);
  return <ClientGuideButton accountId={accountId} autoOpen={mine.ok && mine.data.length === 0} />;
}
