import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { getMyProjects } from "@/entities/project";
import { getViewer, routeFor, SECTIONS } from "@/entities/viewer";
import { ContactSupportButton } from "@/features/contact-support";
import { authedServerApi } from "@/shared/api/server-client";
import { isAuthConfigured } from "@/shared/config/env.public";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";

import type { NavViewer } from "../model/nav";
import { AccountMenu } from "./account-menu";
import { AppNav } from "./app-nav";
import { Breadcrumbs } from "./breadcrumbs";
import { GuideLink } from "./guide-link";
import { HeaderBell } from "./header-bell";
import { MobileNav } from "./mobile-nav";
import { ScrollReset } from "./scroll-reset";
import { SidebarFrame } from "./sidebar-frame";

type Props = {
  /** Extra status shown before the bell (the live-connection badge). */
  status?: ReactNode;
  children: ReactNode;
};

/**
 * The signed-in app's frame on a grey canvas: the sidebar, a card the full
 * height of the screen that collapses to icons, on the left; the top bar, a
 * card in line with the page, above the page's own card(s), which scroll in
 * their own area so nothing slides under the bar. Below `md` the sidebar folds into a menu in the
 * top bar. Navigation lives in the sidebar only; the top bar shows where you
 * are (breadcrumbs), the live status, the bell and your account.
 */
export function AppShell({ status, children }: Props) {
  return (
    // A fixed-height frame (not flex-1, which would let it grow with the page): only the page area scrolls.
    <div className="flex h-dvh shrink-0 gap-3 overflow-hidden bg-muted p-2 sm:p-3">
      <SidebarFrame>
        <Suspense fallback={<NavLoading />}>
          <Sidebar />
        </Suspense>
      </SidebarFrame>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <header className="flex h-14 shrink-0 items-center gap-2 rounded-2xl border bg-card px-2 sm:px-4">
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
            {isAuthConfigured() ? <AccountMenu /> : null}
          </div>
        </header>
        {/* The page scrolls here, below the top bar, never under it. */}
        <div
          id={SCROLL_AREA}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain rounded-2xl"
        >
          {children}
        </div>
        <Suspense fallback={null}>
          <ScrollReset targetId={SCROLL_AREA} />
        </Suspense>
      </div>
    </div>
  );
}

const SCROLL_AREA = "app-scroll-area";

async function navViewer(): Promise<NavViewer | null> {
  const route = routeFor(await getViewer());
  if (route.kind !== "dashboard") return null;
  const { role, id } = route.viewer.account;
  // The sidebar names each team; if they can't load, it still links to the Teams page.
  const projects = await getMyProjects(authedServerApi);
  const teams = projects.ok ? projects.data.map(({ project }) => ({ projectId: project.id, title: project.title })) : [];
  return { role, accountId: id, sections: SECTIONS[role].map(({ id, title }) => ({ id, title })), teams };
}

/** Support is its own group at the bottom of the navigation; it opens a dialog, not a page. */
const support = (
  <ContactSupportButton
    variant="nav"
    extra={
      <Suspense fallback={null}>
        <GuideLink />
      </Suspense>
    }
  />
);

async function Sidebar() {
  const viewer = await navViewer();
  return <AppNav viewer={viewer} support={support} />;
}

async function Menu() {
  const viewer = await navViewer();
  return <MobileNav viewer={viewer} support={support} />;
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
