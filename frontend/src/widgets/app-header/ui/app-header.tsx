import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { ContactSupportButton } from "@/features/contact-support";
import { isAuthConfigured } from "@/shared/config/env.public";

import { AccountMenu } from "./account-menu";
import { GuideLink } from "./guide-link";
import { HeaderBell } from "./header-bell";

type Props = {
  /** The current top-level page, marked with `aria-current`. */
  current?: "dashboard" | "projects" | "jobs" | "developers" | "conversations";
  /** Extra status shown before the account menu (e.g. the connection badge). */
  status?: ReactNode;
};

const NAV = [
  { id: "dashboard", href: "/dashboard", label: "Dashboard" },
  { id: "projects", href: "/projects", label: "Projects" },
  { id: "jobs", href: "/jobs", label: "Jobs" }, // NN-52
  { id: "developers", href: "/developers", label: "Developers" },
  { id: "conversations", href: "/conversations", label: "Conversations" },
] as const;

/**
 * Top bar for signed-in screens: home link, navigation and the account menu (sign out).
 * Phones and tablets: two rows (brand, status and account on top; the links full
 * width below, scrolling sideways if they must). From `lg` (1024 px) up: one row.
 * NN-52's Jobs tab made one row too wide for a 768 px tablet.
 */
export function AppHeader({ current, status }: Props) {
  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-4 px-4 sm:px-6 lg:h-14 lg:flex-nowrap">
        <Link href="/" className="flex h-14 items-center font-semibold tracking-tight lg:h-auto">
          NextNode
        </Link>
        <nav
          aria-label="Main"
          className="order-last -mx-2 flex w-[calc(100%+1rem)] gap-1 overflow-x-auto pb-2 lg:order-none lg:mx-0 lg:w-auto lg:flex-1 lg:overflow-visible lg:pb-0"
        >
          {NAV.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              aria-current={current === item.id ? "page" : undefined}
              className="shrink-0 rounded-md px-2 py-2 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:underline aria-[current=page]:underline-offset-8 lg:py-1"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3 lg:ml-0">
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
      </div>
    </header>
  );
}
