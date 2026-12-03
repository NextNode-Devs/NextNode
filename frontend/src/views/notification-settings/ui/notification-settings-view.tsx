import { LockIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getNotificationSettings, NOTIFICATION_SETTINGS_PATH } from "@/entities/notification";
import { getViewer, routeFor } from "@/entities/viewer";
import { NotificationSettingsForm } from "@/features/notification-settings";
import { authedServerApi } from "@/shared/api/server-client";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";
import { AppHeader } from "@/widgets/app-header";

/**
 * `/settings/notifications` (NN-19, A3 #177): which notifications arrive.
 * Shared with Jay (#102): further settings join `/settings/*` beside this page.
 */
export function NotificationSettingsView() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Notification settings</h1>
          <p className="text-muted-foreground">Choose what NextNode tells you about, and where.</p>
        </header>
        <Suspense fallback={<LoadingCards count={2} label="Loading your notification settings" />}>
          <Settings />
        </Suspense>
      </main>
    </>
  );
}

const SIGN_IN = `/sign-in?redirect_url=${encodeURIComponent(NOTIFICATION_SETTINGS_PATH)}`;
const LOAD_FAILED = "We couldn't load your notification settings";

async function Settings() {
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in") redirect(SIGN_IN);
  if (route.kind === "onboarding") redirect("/onboarding");
  if (route.kind === "error") return <LoadError title={LOAD_FAILED} message={route.message} />;

  const settings = await getNotificationSettings(authedServerApi);
  if (settings.ok) {
    return <NotificationSettingsForm initial={settings.data} audience={route.viewer.account.role} />;
  }
  if (settings.error.code === "UNAUTHENTICATED") redirect(SIGN_IN);
  if (settings.error.code !== "FORBIDDEN") return <LoadError title={LOAD_FAILED} message={settings.error.message} />;
  return (
    <StateCard
      icon={<LockIcon aria-hidden />}
      title="You can't change these settings"
      message={settings.error.message}
      action={
        <Button asChild variant="outline">
          <Link href="/dashboard">Back to your dashboard</Link>
        </Button>
      }
    />
  );
}
