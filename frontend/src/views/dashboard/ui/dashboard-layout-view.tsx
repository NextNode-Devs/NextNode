import type { ReactNode } from "react";

import { TeamLiveRefresh } from "@/entities/team";
import { isAuthConfigured } from "@/shared/config/env.public";
import { OverviewLiveRefresh } from "@/widgets/dashboard-overview";

/**
 * The dashboard's pages: cards straight on the app's grey canvas (no single
 * page card), refreshed live when something they list changes.
 */
export function DashboardLayoutView({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-w-0 flex-1 flex-col gap-3">
      {isAuthConfigured() ? (
        <>
          <OverviewLiveRefresh />
          <TeamLiveRefresh />
        </>
      ) : null}
      {children}
    </main>
  );
}
