"use client";

import { LinkIcon, LoaderCircleIcon, LockIcon, RotateCwIcon, TriangleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useApiClient } from "@/shared/api/browser-client";
import { toast } from "@/shared/lib/toast";
import { Button } from "@/shared/ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";

import { createShareLink, getShareLink, revokeShareLink } from "../api/share-link-api";
import type { ShareLoad } from "../model/share-link";
import { ShareLinkDetails } from "./share-link-details";

const WHAT_IS_SHARED =
  "Anyone with the link can see your name, headline, bio, skills, projects and GitHub, without signing in. " +
  "Your certificates, resume, ratings and references stay private.";

/**
 * NN-47: "Share portfolio" on the developer's own portfolio. Copy the link,
 * turn it off, or make a new one (which stops the old one). Every rule (whose
 * link, one live link) is enforced by the API; this card only shows its answer.
 */
export function SharePortfolioCard() {
  const api = useApiClient();
  const [load, setLoad] = useState<ShareLoad>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const linkField = useRef<HTMLInputElement>(null);
  // Where keyboard focus goes once the button that was pressed has been replaced.
  const focusNext = useRef<"create" | "link" | null>(null);

  useEffect(() => {
    let live = true;
    void getShareLink(api).then((result) => {
      if (!live) return;
      setLoad(
        result.ok
          ? { kind: "ready", link: result.data }
          : { kind: "error", message: result.error.message, denied: result.error.code === "FORBIDDEN" },
      );
    });
    return () => {
      live = false;
    };
  }, [api, attempt]);

  useEffect(() => {
    if (load.kind !== "ready") return;
    const target = focusNext.current;
    focusNext.current = null;
    if (target === "create") createButton.current?.focus();
    if (target === "link") linkField.current?.focus();
  }, [load]);

  const retry = () => {
    setLoad({ kind: "loading" });
    setAttempt((n) => n + 1);
  };

  const make = async (replacing: boolean): Promise<boolean> => {
    const result = await createShareLink(api);
    if (!result.ok) {
      toast({ title: "Couldn't make a share link", description: result.error.message, tone: "error" });
      return false;
    }
    if (!replacing) focusNext.current = "link";
    setLoad({ kind: "ready", link: result.data });
    toast(
      replacing
        ? { title: "New share link made", description: "The old link no longer works.", tone: "success" }
        : { title: "Share link made", description: "Copy it and send it to anyone.", tone: "success" },
    );
    return true;
  };

  const createFirst = async () => {
    setCreating(true);
    await make(false);
    setCreating(false);
  };

  const revoke = async (): Promise<boolean> => {
    const result = await revokeShareLink(api);
    if (!result.ok) {
      toast({ title: "Couldn't turn off the link", description: result.error.message, tone: "error" });
      return false;
    }
    focusNext.current = "create";
    setLoad({ kind: "ready", link: result.data });
    toast({ title: "Share link turned off", description: "Anyone who opens it now sees that it doesn't work.", tone: "success" });
    return true;
  };

  let body: ReactNode;
  if (load.kind === "loading") {
    body = (
      <div role="status" aria-label="Loading your share link" className="space-y-2">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-8 w-48" />
      </div>
    );
  } else if (load.kind === "error" && load.denied) {
    body = (
      <p className="flex items-start gap-1.5 text-muted-foreground">
        <LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        {load.message}
      </p>
    );
  } else if (load.kind === "error") {
    body = (
      <div role="alert" className="space-y-2">
        <p className="flex items-start gap-1.5 text-destructive">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          We couldn&apos;t load your share link. {load.message}
        </p>
        <Button size="sm" variant="outline" onClick={retry}>
          <RotateCwIcon aria-hidden data-icon="inline-start" />
          Try again
        </Button>
      </div>
    );
  } else if (load.link.token === null) {
    body = (
      <div className="space-y-2">
        <p className="font-medium">Your portfolio isn&apos;t shared yet</p>
        <p className="text-muted-foreground">Make a link to send to clients or anyone else, even if they don&apos;t use NextNode.</p>
        <Button ref={createButton} size="sm" onClick={() => void createFirst()} disabled={creating}>
          {creating ? (
            <LoaderCircleIcon aria-hidden data-icon="inline-start" className="motion-safe:animate-spin" />
          ) : (
            <LinkIcon aria-hidden data-icon="inline-start" />
          )}
          {creating ? "Making your link…" : "Create share link"}
        </Button>
      </div>
    );
  } else {
    body = (
      <ShareLinkDetails
        token={load.link.token}
        createdAt={load.link.created_at}
        onNew={() => make(true)}
        onRevoke={revoke}
        linkRef={linkField}
      />
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          <h2>Share your portfolio</h2>
        </CardTitle>
        <CardDescription>{WHAT_IS_SHARED}</CardDescription>
      </CardHeader>
      <CardContent className="text-sm">{body}</CardContent>
    </Card>
  );
}
