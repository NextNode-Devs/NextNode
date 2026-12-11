"use client";

import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

const KEY = "nextnode.sidebar";

// The choice lives in localStorage; this store lets React read it without a hydration mismatch
// (the server and the first render say "expanded") and re-render when it changes, in any tab.
const listeners = new Set<() => void>();
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
const isCollapsed = () => window.localStorage.getItem(KEY) === "collapsed";
const onServer = () => false;

/**
 * The sidebar card. It can collapse to icons and the logo; the choice is kept
 * in this browser. Children read the state from `data-collapsed` with
 * `group-data-[collapsed=true]/sidebar:` classes, so labels stay readable to
 * screen readers (`sr-only`) and each link keeps its name.
 */
export function SidebarFrame({ children }: { children: ReactNode }) {
  const collapsed = useSyncExternalStore(subscribe, isCollapsed, onServer);
  const toggle = () => {
    window.localStorage.setItem(KEY, collapsed ? "expanded" : "collapsed");
    listeners.forEach((notify) => notify());
  };
  const Icon = collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon;

  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        "group/sidebar hidden shrink-0 flex-col gap-5 overflow-x-hidden overflow-y-auto rounded-2xl border bg-card p-3 transition-[width] duration-200 motion-reduce:transition-none md:flex",
        collapsed ? "w-16" : "w-64",
      )}
    >
      <div className={cn("flex items-center gap-1", collapsed ? "flex-col" : "justify-between")}>
        <Link
          href="/"
          aria-label="NextNode home"
          className="flex h-10 items-center gap-2 rounded-lg px-2 font-semibold tracking-tight focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span
            aria-hidden
            className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-highlight text-xs text-highlight-foreground"
          >
            N
          </span>
          <span className={cn(collapsed && "sr-only")}>NextNode</span>
        </Link>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Icon className="size-4" aria-hidden />
        </button>
      </div>
      {children}
    </aside>
  );
}
