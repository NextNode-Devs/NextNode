import { Suspense, type ReactNode } from "react";

import { getViewer, routeFor } from "@/entities/viewer";
import { RealtimeProvider } from "@/shared/api/realtime";
import { isAuthConfigured } from "@/shared/config/env.public";
import { AppShell } from "@/widgets/app-header";
import { ConnectionStatus } from "@/widgets/connection-status";

import { ChatDock } from "./chat-dock";

/**
 * Every signed-in screen: the sidebar, the top bar, the page and the chat
 * bubble. One live socket for all of them; pages with their own live updates reuse it.
 */
export function AppLayoutView({ children }: { children: ReactNode }) {
  if (!isAuthConfigured()) return <AppShell>{children}</AppShell>;
  return (
    <RealtimeProvider>
      <AppShell status={<ConnectionStatus />}>{children}</AppShell>
      <Suspense fallback={null}>
        <Chats />
      </Suspense>
    </RealtimeProvider>
  );
}

/** Only for someone with an account: there is nobody to chat with before onboarding. */
async function Chats() {
  const route = routeFor(await getViewer());
  return route.kind === "dashboard" ? <ChatDock myAccountId={route.viewer.account.id} /> : null;
}
