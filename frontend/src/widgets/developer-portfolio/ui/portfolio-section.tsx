import type { ReactNode } from "react";

import { SECTION_TITLE, type SectionId } from "../model/portfolio-data";

/** One section of the portfolio, as its own card. `aside` sits opposite the title (a count, a rating). */
export function PortfolioSection({ id, aside, children }: { id: SectionId; aside?: ReactNode; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-4 space-y-4 rounded-2xl border bg-card p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-title`} className="text-base font-semibold tracking-tight">
          {SECTION_TITLE[id]}
        </h2>
        {aside ? <div className="text-sm text-muted-foreground">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** A quiet line for a section with nothing in it yet. */
export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">{children}</p>;
}
