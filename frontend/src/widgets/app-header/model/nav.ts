import {
  BellIcon,
  BriefcaseIcon,
  FolderKanbanIcon,
  LayoutDashboardIcon,
  MailIcon,
  MessagesSquareIcon,
  PlusIcon,
  SendIcon,
  UserRoundIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

// Types only: this module runs in the browser, and the viewer slice's runtime is server-only.
import type { Role, SectionId, SectionSpec } from "@/entities/viewer";

/** The role and its dashboard sections, as plain data the server hands the sidebar. */
export type NavViewer = { role: Role; sections: Pick<SectionSpec, "id" | "title">[] };

const sectionHref = (id: SectionId) => `/dashboard/${id}`;

export type NavLink = { href: string; label: string; icon: LucideIcon };
export type NavItem = NavLink & { children?: NavLink[] };

const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  invitations: MailIcon,
  applications: SendIcon,
  "my-projects": FolderKanbanIcon,
  portfolio: UserRoundIcon,
};

/**
 * The app's navigation, by role. Every place lives here once: the top bar
 * carries breadcrumbs, not links, so nothing is listed twice. A person without
 * an account yet (on their way to onboarding) gets no links.
 */
export function navFor(viewer: NavViewer | null): { main: NavItem[]; settings: NavItem[] } {
  if (!viewer) return { main: [], settings: [] };
  const { role } = viewer;
  const dashboard: NavLink[] = viewer.sections.map((spec) => ({
    href: sectionHref(spec.id),
    label: spec.title,
    icon: SECTION_ICONS[spec.id],
  }));
  // Conversations have their own page; they sit under Dashboard, after My projects.
  const projectsAt = dashboard.findIndex((link) => link.href === sectionHref("my-projects"));
  dashboard.splice(projectsAt + 1, 0, { href: "/conversations", label: "Conversations", icon: MessagesSquareIcon });

  return {
    main: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboardIcon, children: dashboard },
      {
        href: "/projects",
        label: "Projects",
        icon: FolderKanbanIcon,
        children: [
          {
            href: "/projects/new",
            label: role === "client" ? "Post a brief" : "Propose an idea",
            icon: PlusIcon,
          },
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
    settings: [{ href: "/settings/notifications", label: "Notifications", icon: BellIcon }],
  };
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
