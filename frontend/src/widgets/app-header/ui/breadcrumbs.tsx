"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/shared/ui/shadcn/breadcrumb";

/** Names for path segments; anything else is spelled out from the segment itself. */
const LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  invitations: "Invitations",
  applications: "Applications",
  "my-projects": "My projects",
  portfolio: "Your portfolio",
  projects: "Projects",
  jobs: "Jobs",
  developers: "Developers",
  conversations: "Conversations",
  teams: "Teams",
  settings: "Settings",
  notifications: "Notifications",
  guide: "How NextNode works",
  invite: "Invitation",
  github: "GitHub",
  setup: "Setup",
  new: "New",
  edit: "Edit",
  me: "Your portfolio",
  "hire-devs": "Hire developers",
  "offer-milestones": "Offer and milestones",
  "final-approval": "Final approval",
  "sign-offer": "Sign the offer",
  "no-access": "No access",
};

/** What a numeric or token segment is, from the segment before it. */
const ITEM_OF: Record<string, string> = {
  projects: "Project",
  jobs: "Job",
  developers: "Developer",
  conversations: "Conversation",
  invite: "Link",
};

function label(segment: string, previous: string | undefined): string {
  if (LABELS[segment]) return LABELS[segment];
  if (previous && ITEM_OF[previous]) return ITEM_OF[previous];
  const words = segment.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Levels with no page of their own, shown as text: a link there would 404 (and
 * Next.js prefetches every link it shows). Keep in step with `src/app`.
 */
const NO_PAGE = [/^\/github$/, /^\/invite$/, /^\/projects\/[^/]+\/deposit$/];

const hasPage = (href: string) => !NO_PAGE.some((pattern) => pattern.test(href));

/** Where you are, from the address: each level with a page links back up. */
export function Breadcrumbs() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return null;
  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap">
        {segments.map((segment, i) => {
          const href = `/${segments.slice(0, i + 1).join("/")}`;
          const text = label(segment, segments[i - 1]);
          const last = i === segments.length - 1;
          return (
            <Fragment key={href}>
              {i > 0 ? <BreadcrumbSeparator className="hidden sm:block" /> : null}
              <BreadcrumbItem className={last ? "min-w-0" : "hidden shrink-0 sm:inline-flex"}>
                {last ? (
                  <BreadcrumbPage className="truncate font-medium">{text}</BreadcrumbPage>
                ) : !hasPage(href) ? (
                  <span>{text}</span>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link href={href}>{text}</Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
