import Link from "next/link";
import { Suspense } from "react";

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
    <>
      <header className="border-b">
        <div className="mx-auto flex w-full max-w-5xl items-center px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="rounded-sm font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            NextNode
          </Link>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
        <Suspense fallback={<LoadingPortfolio />}>
          <Screen token={token} />
        </Suspense>
      </main>
    </>
  );
}

async function Screen({ token }: Props) {
  return <SharedPortfolioScreen token={await token} />;
}
