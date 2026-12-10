import {
  BriefcaseIcon,
  CompassIcon,
  FolderKanbanIcon,
  LayoutDashboardIcon,
  PencilIcon,
  PlusIcon,
  SettingsIcon,
  UserRoundIcon,
  UsersIcon,
  UsersRoundIcon,
  type LucideIcon,
} from "lucide-react";

// Types only: this module runs in the browser, and the viewer slice's runtime is server-only.
import type { Role, SectionId, SectionSpec } from "@/entities/viewer";

/** A team the viewer is on, named by its project (teams have no name of their own). */
export type NavTeam = { projectId: number; title: string };

/** The role, its dashboard sections and teams, as plain data the server hands the sidebar. */
export type NavViewer = {
  role: Role;
  accountId?: number;
  sections: Pick<SectionSpec, "id" | "title">[];
  teams?: NavTeam[];
};

/** How many teams the sidebar names under Teams; the Teams page lists them all. */
export const NAV_TEAMS_MAX = 6;

const sectionHref = (id: SectionId) => `/dashboard/${id}`;

export type NavLink = { href: string; label: string; icon: LucideIcon };
export type NavItem = NavLink & { children?: NavLink[] };


export type NavGroup = { id: string; label: string | null; items: NavItem[] };

/** The dashboard's old lists, now tabs of Teams: those pages belong to the Teams link. */
const TEAMS_SECTIONS: SectionId[] = ["my-projects", "applications", "invitations"];

/**
 * The app's navigation, by role, in labelled groups: the dashboard and your
 * teams (each team under it, by project), places to explore, and (pinned at
 * the bottom) your account. Chats live in the chat bubble, not here. Every
 * place is listed once: the top bar carries breadcrumbs, not links. A person
 * without an account yet (on their way to onboarding) gets no links.
 */
export function navFor(viewer: NavViewer | null): { groups: NavGroup[]; account: NavItem[] } {
  if (!viewer) return { groups: [], account: [] };
  const { role, sections, teams = [] } = viewer;
  const has = (id: SectionId) => sections.find((spec) => spec.id === id);
  const teamLinks: NavLink[] = teams
    .slice(0, NAV_TEAMS_MAX)
    .map((team) => ({ href: `/projects/${team.projectId}`, label: team.title, icon: FolderKanbanIcon }));

  const portfolio = has("portfolio");
  return {
    groups: [
      {
        id: "home",
        label: null,
        items: [
          { href: "/dashboard", label: "Dashboard", icon: LayoutDashboardIcon },
          { href: "/teams", label: "Teams", icon: UsersRoundIcon, children: teamLinks.length ? teamLinks : undefined },
        ],
      },
      {
        id: "explore",
        label: "Explore",
        items: [
          {
            href: "/projects",
            label: "Projects",
            icon: CompassIcon,
            children: [
              { href: "/projects/new", label: role === "client" ? "Post a brief" : "Propose an idea", icon: PlusIcon },
            ],
          },
          {
            href: "/jobs",
            label: "Jobs",
            icon: BriefcaseIcon,
            children: role === "client" ? [{ href: "/jobs/new", label: "Post a job", icon: PlusIcon }] : undefined,
          },
          { href: "/developers", label: "Developers", icon: UsersIcon },
        ],
      },
    ],
    account: [
      ...(portfolio
        ? [
            {
              href: sectionHref("portfolio"),
              label: portfolio.title,
              icon: UserRoundIcon,
              children: [{ href: "/developers/me/edit", label: "Edit portfolio", icon: PencilIcon }],
            },
          ]
        : []),
      { href: "/settings", label: "Settings", icon: SettingsIcon },
    ],
  };
}

/**
 * Addresses that belong to a link other than the one their path suggests: a
 * developer's own portfolio (`/developers/7`) is "Your portfolio", not Developers;
 * the dashboard's project, application and invitation lists are Teams.
 */
export function navPath(pathname: string, viewer: NavViewer | null): string {
  if (TEAMS_SECTIONS.some((id) => pathname === sectionHref(id))) return "/teams";
  const mine = viewer?.accountId !== undefined && viewer.sections.some((s) => s.id === "portfolio");
  return mine && pathname === `/developers/${viewer.accountId}` ? sectionHref("portfolio") : pathname;
}

/** Every link's href, for finding the one the page belongs to. */
export function allHrefs(items: NavItem[]): string[] {
  return items.flatMap((item) => [item.href, ...(item.children ?? []).map((child) => child.href)]);
}

/**
 * The link the current page belongs to: the longest href the path starts with
 * (`/projects/12/team` → Projects, `/dashboard/invitations` → Invitations).
 */
export function currentHref(pathname: string, hrefs: string[]): string | undefined {
  return hrefs
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
}
