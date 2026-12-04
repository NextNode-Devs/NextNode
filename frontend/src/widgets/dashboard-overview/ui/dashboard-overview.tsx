import { LockIcon } from "lucide-react";
import Link from "next/link";

import type { ApiResult } from "@/shared/api/types";
import { LoadError } from "@/shared/ui/load-states";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";

import type { OverviewData } from "../model/overview";
import { InboxTabs } from "./inbox-tabs";
import { RoleOverview } from "./role-overview";

type Props = {
  accountRole: "developer" | "client";
  result: ApiResult<OverviewData>;
};

/**
 * The unified dashboard (NN-32 #88, on A5 #179): every project with the
 * viewer's role, progress and latest update, a role filter, what needs their
 * attention, and their conversations with unread counts.
 */
export function DashboardOverview({ accountRole, result }: Props) {
  return (
    <section aria-labelledby="overview-title" className="space-y-4">
      <h2 id="overview-title" className="text-xl font-semibold tracking-tight">
        Everything in one place
      </h2>
      {result.ok ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                <h3>Your projects</h3>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <RoleOverview projects={result.data.projects} attention={result.data.attention} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                <h3>Messages</h3>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <InboxTabs items={result.data.conversations} accountRole={accountRole} />
            </CardContent>
          </Card>
        </div>
      ) : result.error.code === "FORBIDDEN" ? (
        <StateCard
          icon={<LockIcon aria-hidden />}
          title="You can't see this overview"
          message={result.error.message}
          action={
            <Button asChild variant="outline">
              <Link href="/projects">Browse projects</Link>
            </Button>
          }
        />
      ) : (
        <LoadError title="We couldn't load your overview" message={result.error.message} />
      )}
    </section>
  );
}
