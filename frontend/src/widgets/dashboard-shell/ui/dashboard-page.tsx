import type { LucideIcon } from "lucide-react";
import { useId, type ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

type PageProps = {
  title: string;
  description?: ReactNode;
  /** A section's icon, shown beside its title. */
  icon?: LucideIcon;
  /** Shown beside the title from `sm` up, under it on phones. Never stretched. */
  action?: ReactNode;
  /** The overview's welcome: a taller, tinted heading card. */
  banner?: boolean;
  children: ReactNode;
};

/**
 * One dashboard page, as a named region: its heading (the page's only `h1`) in
 * a card of its own, then the page's cards, all on the app's grey canvas.
 */
export function DashboardPage({ title, description, icon: Icon, action, banner = false, children }: PageProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <header
        className={cn(
          "flex flex-col gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between lg:px-6",
          banner && "bg-linear-to-br from-highlight/10 via-card to-card py-7 lg:px-8 lg:py-9",
        )}
      >
        <div className="flex min-w-0 flex-1 items-start gap-4">
          {Icon ? (
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-highlight/10 text-highlight ring-1 ring-highlight/20">
              <Icon className="size-5" aria-hidden />
            </span>
          ) : null}
          <div className="min-w-0 flex-1 space-y-1">
            <h1
              id={headingId}
              className={cn("font-semibold tracking-tight", banner ? "text-2xl lg:text-3xl" : "text-xl sm:text-2xl")}
            >
              {title}
            </h1>
            {description ? <div className="text-sm text-muted-foreground">{description}</div> : null}
          </div>
        </div>
        {action ? <div className="flex shrink-0 flex-wrap gap-2 self-start sm:self-auto">{action}</div> : null}
      </header>
      {children}
    </section>
  );
}
