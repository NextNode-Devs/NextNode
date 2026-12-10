import { LockIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { getNotificationSettings } from "@/entities/notification";
import { getViewer, routeFor } from "@/entities/viewer";
import { AvatarSettings } from "@/features/change-avatar";
import { NotificationSettingsForm } from "@/features/notification-settings";
import { authedServerApi } from "@/shared/api/server-client";
import { isAuthConfigured } from "@/shared/config/env.public";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { PageCard } from "@/shared/ui/molecules/page-card";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";

/**
 * `/settings`: one page for the account's settings, each part its own
 * section: the profile picture, then which notifications arrive (NN-19, A3
 * #177, formerly `/settings/notifications`).
 */
export function SettingsView() {
  return (
    <PageCard width="narrow">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Settings</h1>
        <p className="text-muted-foreground">Your picture, and what NextNode tells you about.</p>
      </header>
      <Suspense fallback={<LoadingCards count={2} label="Loading your settings" />}>
        <Settings />
      </Suspense>
    </PageCard>
  );
}

const SIGN_IN = `/sign-in?redirect_url=${encodeURIComponent("/settings")}`;
const LOAD_FAILED = "We couldn't load your notification settings";

async function Settings() {
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in") redirect(SIGN_IN);
  if (route.kind === "onboarding") redirect("/onboarding");
  if (route.kind === "error") return <LoadError title="We couldn't load your settings" message={route.message} />;

  const { account } = route.viewer;
  const settings = await getNotificationSettings(authedServerApi);
  if (!settings.ok && settings.error.code === "UNAUTHENTICATED") redirect(SIGN_IN);

  return (
    <div className="space-y-6">
      <SettingsSection id="picture" title="Profile picture">
        {isAuthConfigured() ? (
          <AvatarSettings name={account.display_name} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Sign-in isn&apos;t set up on this server, so pictures can&apos;t be changed.
          </p>
        )}
      </SettingsSection>

      <SettingsSection
        id="notifications"
        title="Notifications"
        description="Choose what NextNode tells you about, and where."
      >
        {settings.ok ? (
          <NotificationSettingsForm initial={settings.data} audience={account.role} />
        ) : settings.error.code === "FORBIDDEN" ? (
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
        ) : (
          <LoadError title={LOAD_FAILED} message={settings.error.message} />
        )}
      </SettingsSection>
    </div>
  );
}

function SettingsSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-4 space-y-4 rounded-xl border p-5">
      <div className="space-y-1">
        <h2 id={`${id}-title`} className="text-lg font-semibold">
          {title}
        </h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}
