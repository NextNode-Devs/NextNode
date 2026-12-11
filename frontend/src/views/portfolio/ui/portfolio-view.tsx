import { CircleCheckIcon, LockIcon, PencilIcon, SearchXIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCertificates, getPortfolio, getShippedProjects, portfolioHref } from "@/entities/developer";
import { getRatingSummary, getReferences, RatingCard } from "@/entities/rating";
import { getViewer, routeFor } from "@/entities/viewer";
import { SharePortfolioCard } from "@/features/share-portfolio";
import { CertificateList } from "@/features/view-certificate";
import { authedServerApi } from "@/shared/api/server-client";
import type { ApiResult } from "@/shared/api/types";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { PageCard } from "@/shared/ui/molecules/page-card";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/shadcn/alert";
import { Button } from "@/shared/ui/shadcn/button";
import { DeveloperPortfolio, type Loaded } from "@/widgets/developer-portfolio";

import { PortfolioActions } from "./portfolio-actions";

type Props = {
  /** A developer's account id, or `"me"` for the signed-in developer's own. */
  developerId: Promise<string>;
  /** `?saved=1` after the owner saves, so the change is confirmed on the page they land on. */
  saved?: Promise<boolean>;
};

/** `/developers/[id]`: a developer's portfolio, for any signed-in user. */
export function PortfolioView(props: Props) {
  return (
    <PageCard>
      <Suspense fallback={<LoadingCards count={2} label="Loading the portfolio" />}>
        <PortfolioScreen {...props} />
      </Suspense>
    </PageCard>
  );
}

const directoryLink = (
  <Button asChild variant="outline">
    <Link href="/developers">Browse developers</Link>
  </Button>
);

async function PortfolioScreen({ developerId, saved }: Props) {
  const id = await developerId;
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in") redirect(`/sign-in?redirect_url=/developers/${encodeURIComponent(id)}`);
  if (route.kind === "onboarding") redirect("/onboarding");
  if (route.kind === "error") {
    return (
      <>
        <h1 className="sr-only">Portfolio</h1>
        <LoadError title="We couldn't load this portfolio" message={route.message} />
      </>
    );
  }

  const me = route.viewer.account;
  if (id === "me") {
    if (me.role === "developer") redirect(portfolioHref(me.id));
    return (
      <StateCard
        as="h1"
        icon={<LockIcon aria-hidden />}
        title="Clients don't have a portfolio"
        message="Portfolios belong to developer accounts. You can browse developers and open theirs."
        action={directoryLink}
      />
    );
  }

  const accountId = /^\d+$/.test(id) ? Number(id) : null;
  // All at once, so the page waits for the slowest request rather than their sum.
  const [result, certificates, shipped, ratings, references] = accountId
    ? await Promise.all([
        getPortfolio(authedServerApi, accountId),
        getCertificates(authedServerApi, accountId),
        getShippedProjects(authedServerApi, accountId),
        getRatingSummary(authedServerApi, accountId),
        getReferences(authedServerApi, accountId),
      ])
    : [null, null, null, null, null];
  if (!result || (!result.ok && result.error.code === "NOT_FOUND")) {
    return (
      <StateCard
        as="h1"
        icon={<SearchXIcon aria-hidden />}
        title="Developer not found"
        message="This link doesn't match a developer on NextNode. It may be mistyped, or the account may belong to a client."
        action={directoryLink}
      />
    );
  }
  if (!result.ok && result.error.code === "FORBIDDEN") {
    return (
      <StateCard
        as="h1"
        icon={<LockIcon aria-hidden />}
        title="You can't view this portfolio"
        message={result.error.message}
        action={directoryLink}
      />
    );
  }
  if (!result.ok) {
    return (
      <>
        <h1 className="sr-only">Portfolio</h1>
        <LoadError title="We couldn't load this portfolio" message={result.error.message} />
      </>
    );
  }

  const portfolio = result.data;
  const justSaved = portfolio.is_owner && (await saved);
  return (
    <>
      {justSaved ? (
        <Alert role="status" className="border-success/40">
          <CircleCheckIcon className="text-success" aria-hidden />
          <AlertTitle>Portfolio saved</AlertTitle>
          <AlertDescription>This is how clients and other developers see it now.</AlertDescription>
        </Alert>
      ) : null}
      <DeveloperPortfolio
        portfolio={portfolio}
        isOwner={portfolio.is_owner}
        resumeUrl={portfolio.resume_url}
        shipped={loaded(shipped)}
        references={loaded(references)}
        rating={ratings?.ok ? <RatingCard summary={ratings.data} /> : null}
        certificates={
          certificates?.ok ? (
            certificates.data.length ? (
              <CertificateList accountId={portfolio.account_id} certificates={certificates.data} />
            ) : null
          ) : (
            <p role="alert" className="text-sm text-destructive">
              We couldn&apos;t load the certificates. {certificates?.ok === false ? certificates.error.message : ""}
            </p>
          )
        }
        actions={
          portfolio.is_owner ? (
            <Button asChild>
              <Link href="/developers/me/edit">
                <PencilIcon aria-hidden /> Edit portfolio
              </Link>
            </Button>
          ) : (
            <PortfolioActions portfolio={portfolio} viewerRole={me.role} />
          )
        }
        contact={
          portfolio.is_owner ? (
            <>
              <p>
                Clients and Team Leads reach you through NextNode: an invitation to lead a project or join a team,
                then the conversation that opens with it. Your email address is never shown.
              </p>
              {/* NN-47: the owner shares a read-only copy of this portfolio. */}
              <SharePortfolioCard />
            </>
          ) : (
            <p>
              {me.role === "client"
                ? `To work with ${portfolio.display_name}, invite them to lead one of your posted projects. A conversation opens when you do.`
                : `Team Leads with open spots can invite ${portfolio.display_name} to their team. A conversation opens when they do.`}{" "}
              NextNode never shows email addresses.
            </p>
          )
        }
      />
    </>
  );
}

/** One section's request, as the portfolio layout shows it. */
function loaded<T>(result: ApiResult<T> | null): Loaded<T> | undefined {
  if (!result) return undefined;
  return result.ok ? { ok: true, data: result.data } : { ok: false, message: result.error.message };
}
