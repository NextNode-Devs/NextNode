"use client";

import { EyeIcon, LinkIcon, RotateCwIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { getSharedPortfolio, type PublicPortfolio } from "@/entities/developer";
import { createBrowserApi } from "@/shared/api/browser-client";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/shadcn/alert";
import { Button } from "@/shared/ui/shadcn/button";
import { DeveloperPortfolio } from "@/widgets/developer-portfolio";

import { LoadingPortfolio } from "./loading-portfolio";

type Load =
  | { kind: "loading" }
  | { kind: "missing"; message: string }
  | { kind: "error"; message: string }
  | { kind: "ready"; portfolio: PublicPortfolio };

/** The share page is public: it never sends a session token, signed in or not. */
const noToken = async () => null;

/**
 * NN-47: the read-only portfolio behind a share link. Fetched from the
 * visitor's browser rather than the Next.js server, so the API's rate limit
 * counts each visitor on their own instead of everyone as one server.
 */
export function SharedPortfolioScreen({ token }: { token: string }) {
  const api = useMemo(() => createBrowserApi(noToken), []);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void getSharedPortfolio(api, token).then((result) => {
      if (!live) return;
      if (result.ok) setLoad({ kind: "ready", portfolio: result.data });
      else if (result.error.code === "NOT_FOUND") setLoad({ kind: "missing", message: result.error.message });
      else setLoad({ kind: "error", message: result.error.message });
    });
    return () => {
      live = false;
    };
  }, [api, token, attempt]);

  const retry = () => {
    setLoad({ kind: "loading" });
    setAttempt((n) => n + 1);
  };

  switch (load.kind) {
    case "loading":
      return <LoadingPortfolio />;
    case "missing":
      return (
        <StateCard
          as="h1"
          icon={<LinkIcon aria-hidden />}
          title="This portfolio link doesn't work"
          message={`${load.message} Ask the developer who sent it for a new link.`}
          action={
            <Button asChild variant="outline">
              <Link href="/">Go to NextNode</Link>
            </Button>
          }
        />
      );
    case "error":
      return (
        <>
          <h1 className="sr-only">Shared portfolio</h1>
          <StateCard
            icon={<TriangleAlertIcon aria-hidden />}
            title="We couldn't load this portfolio"
            message={load.message}
            action={
              <Button variant="outline" onClick={retry}>
                <RotateCwIcon aria-hidden data-icon="inline-start" />
                Try again
              </Button>
            }
          />
        </>
      );
    case "ready":
      return (
        <>
          <Alert role="note">
            <EyeIcon aria-hidden />
            <AlertTitle>Read-only portfolio</AlertTitle>
            <AlertDescription>
              {load.portfolio.display_name} shared this link with you. It shows their public profile only.
            </AlertDescription>
          </Alert>
          <DeveloperPortfolio
            portfolio={load.portfolio}
            codeLinkLabel="Code link"
            contact={
              <>
                <p>
                  {load.portfolio.display_name} is contacted through NextNode, which never shows email addresses. Sign
                  up as a client to invite them to lead your project.
                </p>
                <Button asChild variant="outline">
                  <Link href="/sign-up">Sign up for NextNode</Link>
                </Button>
              </>
            }
          />
        </>
      );
  }
}
