import type { ReactNode } from "react";

import { RealtimeProvider } from "@/shared/api/realtime";
import { isAuthConfigured } from "@/shared/config/env.public";
import { AppShell } from "@/widgets/app-header";
import { ConnectionStatus } from "@/widgets/connection-status";

/**
 * Every signed-in screen: the sidebar, the top bar and the page. One live
 * socket for all of them; pages with their own live updates reuse it.
 */
export function AppLayoutView({ children }: { children: ReactNode }) {
  if (!isAuthConfigured()) return <AppShell>{children}</AppShell>;
  return (
    <RealtimeProvider>
      <AppShell status={<ConnectionStatus />}>{children}</AppShell>
    </RealtimeProvider>
  );
}
