"use client";

import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState, type ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

import { allHrefs, currentHref, navFor, navPath, type NavGroup, type NavItem, type NavViewer } from "../model/nav";

type Props = {
  /** Null for someone without an account yet: no links. */
  viewer: NavViewer | null;
  /** Called after a link is chosen (the phone menu closes itself). */
  onNavigate?: () => void;
  /** The "Support" group's button, which opens a dialog rather than a page. */
  support?: ReactNode;
};

/** When the sidebar is collapsed to icons: labels stay for screen readers only. */
const COLLAPSED_LABEL = "truncate group-data-[collapsed=true]/sidebar:sr-only";
const COLLAPSED_HIDE = "group-data-[collapsed=true]/sidebar:hidden";

/**
 * The app's navigation in labelled groups that fold away, with the pages
 * inside a place nested underneath it. The link for the page you are on
 * carries `aria-current="page"`; its parent and its group stay open. Account
 * and Support are pinned to the bottom. In a collapsed sidebar only the icons
 * show, each still named.
 */
export function AppNav({ viewer, onNavigate, support }: Props) {
  const pathname = usePathname();
  const { groups, account } = navFor(viewer);
  const bottom: NavGroup = { id: "account", label: "Account", items: account };
  const current = currentHref(navPath(pathname, viewer), allHrefs([...groups, bottom].flatMap((g) => g.items)));
  const shared = { current, onNavigate };
  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-4">
      {groups.map((group) => (
        <Group key={group.id} group={group} {...shared} />
      ))}
      {account.length > 0 || support ? (
        <div className="mt-auto flex flex-col gap-4 border-t pt-4">
          {account.length > 0 ? <Group group={bottom} {...shared} /> : null}
          {support ? (
            <Group group={{ id: "support", label: "Support", items: [] }} {...shared}>
              {support}
            </Group>
          ) : null}
        </div>
      ) : null}
    </nav>
  );
}

type GroupProps = { group: NavGroup; current?: string; onNavigate?: () => void; children?: ReactNode };

function Group({ group, current, onNavigate, children }: GroupProps) {
  const uid = useId(); // the sidebar and the phone menu can both be on the page
  const [open, setOpen] = useState(true);
  const holdsCurrent = group.items.some(
    (item) => item.href === current || item.children?.some((child) => child.href === current),
  );
  const shown = open || holdsCurrent; // the page you're on never folds away
  const listId = `${uid}-list`;

  return (
    <div className="space-y-1">
      {group.label ? (
        <button
          type="button"
          onClick={() => setOpen((was) => !was)}
          aria-expanded={shown}
          aria-controls={listId}
          disabled={holdsCurrent}
          className={cn(
            "flex w-full items-center justify-between rounded-md px-3 py-1 text-[0.6875rem] font-semibold tracking-wider text-muted-foreground/80 uppercase hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default disabled:hover:text-muted-foreground/80",
            COLLAPSED_HIDE,
          )}
        >
          <span id={`${uid}-label`}>{group.label}</span>
          <ChevronDownIcon
            aria-hidden
            className={cn("size-3.5 transition-transform motion-reduce:transition-none", !shown && "-rotate-90")}
          />
        </button>
      ) : null}
      <div id={listId} className={cn(!shown && "hidden group-data-[collapsed=true]/sidebar:block")}>
        {group.items.length ? (
          <ul className="space-y-0.5" aria-labelledby={group.label ? `${uid}-label` : undefined}>
            {group.items.map((item) => (
              <Item key={item.href} item={item} current={current} onNavigate={onNavigate} />
            ))}
          </ul>
        ) : null}
        {children}
      </div>
    </div>
  );
}

function Item({ item, current, onNavigate }: { item: NavItem; current?: string; onNavigate?: () => void }) {
  const Icon = item.icon;
  const open = item.href === current || item.children?.some((child) => child.href === current);
  return (
    <li>
      <Link
        href={item.href}
        onClick={onNavigate}
        title={item.label}
        aria-current={item.href === current ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none group-data-[collapsed=true]/sidebar:justify-center group-data-[collapsed=true]/sidebar:px-0",
          "aria-[current=page]:bg-highlight aria-[current=page]:text-highlight-foreground",
          open && "bg-muted/60 text-foreground",
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden />
        <span className={COLLAPSED_LABEL}>{item.label}</span>
      </Link>
      {item.children?.length ? (
        <ul className={cn("mt-0.5 ml-5 space-y-0.5 border-l pl-3", COLLAPSED_HIDE)}>
          {item.children.map((child) => {
            const ChildIcon = child.icon;
            return (
              <li key={child.href}>
                <Link
                  href={child.href}
                  onClick={onNavigate}
                  aria-current={child.href === current ? "page" : undefined}
                  className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[0.8125rem] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-highlight/10 aria-[current=page]:font-medium aria-[current=page]:text-highlight"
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
}
