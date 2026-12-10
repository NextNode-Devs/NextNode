import type { ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

type Props = {
  /** `full` uses the whole width; `narrow` centres a form-width column inside the card. */
  width?: "full" | "narrow";
  className?: string;
  /** On wide screens, exactly fill the space under the top bar; the page's own panels scroll inside it. */
  fit?: boolean;
  children: ReactNode;
};

/** A screen's `main`, as one card on the app's grey canvas. */
export function PageCard({ width = "full", className, fit = false, children }: Props) {
  return (
    <main
      className={cn(
        "flex w-full flex-1 flex-col rounded-2xl border bg-card px-4 py-6 sm:px-6 lg:px-10 lg:py-8",
        fit && "lg:min-h-0 lg:overflow-hidden",
        className,
      )}
    >
      <div
        className={cn(
          "flex w-full flex-1 flex-col gap-6",
          width === "narrow" && "mx-auto max-w-3xl",
          fit && "lg:min-h-0",
        )}
      >
        {children}
      </div>
    </main>
  );
}
