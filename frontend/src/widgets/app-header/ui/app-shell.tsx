import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { getViewer, routeFor, SECTIONS } from "@/entities/viewer";
import { ContactSupportButton } from "@/features/contact-support";
import { isAuthConfigured } from "@/shared/config/env.public";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";

import type { NavViewer } from "../model/nav";
import { AccountMenu } from "./account-menu";
import { AppNav } from "./app-nav";
import { Breadcrumbs } from "./breadcrumbs";
import { GuideLink } from "./guide-link";
import { HeaderBell } from "./header-bell";
import { MobileNav } from "./mobile-nav";

type Props = {
  /** Extra status shown before the bell (the live-connection badge). */
  status?: ReactNode;
  children: ReactNode;
};

/**
 * The signed-in app's frame on a grey canvas: the sidebar, a card the full
 * height of the screen, on the left; the top bar, a card in line with the page,
 * above the page's own card(s). Below `md` the sidebar folds into a menu in the
 * top bar. Navigation lives in the sidebar only; the top bar shows where you
 * are (breadcrumbs) and your account.
 */
export function AppShell({ status, children }: Props) {
  return (
    <div className="flex min-h-dvh flex-1 gap-3 bg-muted p-2 sm:p-3">
      <aside className="sticky top-3 hidden h-[calc(100dvh-1.5rem)] w-64 shrink-0 flex-col gap-6 overflow-y-auto rounded-2xl border bg-card p-3 md:flex">
        <Link
          href="/"
          className="flex h-10 items-center gap-2 rounded-lg px-3 font-semibold tracking-tight focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="flex size-7 items-center justify-center rounded-lg bg-highlight text-xs text-highlight-foreground">
            N
          </span>
          NextNode
        </Link>
        <Suspense fallback={<NavLoading />}>
          <Sidebar />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <header className="sticky top-2 z-30 flex h-14 shrink-0 items-center gap-2 rounded-2xl border bg-card px-2 sm:top-3 sm:px-4">
          <Suspense fallback={<span className="size-9 md:hidden" aria-hidden />}>
            <Menu />
          </Suspense>
          <Link href="/" className="font-semibold tracking-tight md:hidden">
            NextNode
          </Link>
          <div className="hidden min-w-0 flex-1 sm:block md:pl-1">
            {/* The address is request data on dynamic routes: read it inside Suspense. */}
            <Suspense fallback={null}>
              <Breadcrumbs />
            </Suspense>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            {status}
            {isAuthConfigured() ? (
              <Suspense fallback={<span className="size-9" aria-hidden />}>
                <HeaderBell />
              </Suspense>
            ) : null}
            <ContactSupportButton
              variant="compact"
              extra={
                <Suspense fallback={null}>
                  <GuideLink />
                </Suspense>
              }
            />
            {isAuthConfigured() ? <AccountMenu /> : null}
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

async function navViewer(): Promise<NavViewer | null> {
  const route = routeFor(await getViewer());
  if (route.kind !== "dashboard") return null;
  const { role } = route.viewer.account;
  return { role, sections: SECTIONS[role].map(({ id, title }) => ({ id, title })) };
}

async function Sidebar() {
  const viewer = await navViewer();
  return <AppNav viewer={viewer} />;
}

async function Menu() {
  const viewer = await navViewer();
  return <MobileNav viewer={viewer} />;
}

function NavLoading() {
  return (
    <div className="space-y-2" role="status" aria-label="Loading navigation">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  );
}
