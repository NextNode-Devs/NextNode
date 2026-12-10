"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/shared/lib/utils";

import { allHrefs, currentHref, navFor, type NavItem, type NavViewer } from "../model/nav";

type Props = {
  /** Null for someone without an account yet: no links. */
  viewer: NavViewer | null;
  /** Called after a link is chosen (the phone menu closes itself). */
  onNavigate?: () => void;
};

/**
 * The app's navigation: top-level places with the pages inside them nested
 * underneath. The link for the page you are on carries `aria-current="page"`;
 * its parent is shown as open.
 */
export function AppNav({ viewer, onNavigate }: Props) {
  const pathname = usePathname();
  const { main, settings } = navFor(viewer);
  const current = currentHref(pathname, allHrefs([...main, ...settings]));
  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-6">
      <Group items={main} current={current} onNavigate={onNavigate} />
      {settings.length > 0 ? (
        <div className="mt-auto space-y-2">
          <p className="px-3 text-xs font-medium tracking-wider text-muted-foreground uppercase">Settings</p>
          <Group items={settings} current={current} onNavigate={onNavigate} />
        </div>
      ) : null}
    </nav>
  );
}

function Group({ items, current, onNavigate }: { items: NavItem[]; current?: string; onNavigate?: () => void }) {
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const Icon = item.icon;
        const open = item.href === current || item.children?.some((child) => child.href === current);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={item.href === current ? "page" : undefined}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                "aria-[current=page]:bg-highlight aria-[current=page]:text-highlight-foreground",
                open && "text-foreground",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              {item.label}
            </Link>
            {item.children?.length ? (
              <ul className="mt-1 ml-5 space-y-0.5 border-l pl-3">
                {item.children.map((child) => {
                  const ChildIcon = child.icon;
                  return (
                    <li key={child.href}>
                      <Link
                        href={child.href}
                        onClick={onNavigate}
                        aria-current={child.href === current ? "page" : undefined}
                        className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-highlight/10 aria-[current=page]:font-medium aria-[current=page]:text-highlight"
                      >
                        <ChildIcon className="size-3.5 shrink-0" aria-hidden />
                        {child.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
