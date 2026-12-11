import Link from "next/link";
import { Suspense } from "react";

import { PageCard } from "@/shared/ui/molecules/page-card";

import { LoadingPortfolio } from "./loading-portfolio";
import { SharedPortfolioScreen } from "./shared-portfolio-screen";

type Props = { token: Promise<string> };

/**
 * `/share/portfolios/[token]` (NN-47): a developer's portfolio, read-only, for
 * anyone with the link. Not behind the sign-in gate (`proxy.ts` doesn't list
 * `/share`), so it has its own plain header rather than the signed-in app header.
 */
export function SharedPortfolioView({ token }: Props) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col gap-3 bg-muted p-2 sm:p-3">
      <header className="flex h-14 items-center rounded-2xl border bg-card px-4">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-sm font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            aria-hidden
            className="flex size-7 items-center justify-center rounded-lg bg-highlight text-sm text-highlight-foreground"
          >
            N
          </span>
          NextNode
        </Link>
      </header>
      <PageCard>
        <Suspense fallback={<LoadingPortfolio />}>
          <Screen token={token} />
        </Suspense>
      </PageCard>
    </div>
  );
}

async function Screen({ token }: Props) {
  return <SharedPortfolioScreen token={await token} />;
}
