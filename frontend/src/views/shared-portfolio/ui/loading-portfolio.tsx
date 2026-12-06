import { Skeleton } from "@/shared/ui/shadcn/skeleton";

/** The shared portfolio's loading state: the same shape as the page, so nothing jumps when it arrives. */
export function LoadingPortfolio() {
  return (
    <div role="status" aria-label="Loading the portfolio" className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-9 w-2/3 max-w-sm" />
        <Skeleton className="h-5 w-1/2 max-w-xs" />
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    </div>
  );
}
