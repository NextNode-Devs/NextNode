"use client";

import {
  ExternalLinkIcon,
  FileSignatureIcon,
  LoaderCircleIcon,
  MailIcon,
  RefreshCwIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  UserPlusIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import {
  ACCESS_LABEL,
  acceptNda,
  joinRepository,
  syncAccess,
  type RepoAccessState,
  type RepositoryPage,
} from "@/entities/repository";
import type { BrowserApi } from "@/shared/api/browser-client";
import { toast } from "@/shared/lib/toast";
import { Button } from "@/shared/ui/shadcn/button";

type Props = { api: BrowserApi; page: RepositoryPage; projectId: string; onChanged: () => void };

const JOINED: Record<RepoAccessState, { title: string; description: string }> = {
  joined: { title: "You're in the repository", description: "Open it on GitHub from this page." },
  invited: { title: "Invitation sent", description: "Accept it from GitHub's email, or open it on GitHub." },
  requested: {
    title: "Access requested",
    description: "GitHub refused the invitation, so the repository admin and the client were asked to add you.",
  },
};

/** The viewer's own access: the NDA first, then their GitHub invitation (join or request it); the admin's re-sync. */
export function RepositoryAccess({ api, page, projectId, onChanged }: Props) {
  const [busy, setBusy] = useState<"nda" | "sync" | "join" | null>(null);
  const can = (action: string) => page.actions.includes(action as never);
  const login = page.my_github_login;
  const state = page.my_access_state;

  const accept = async () => {
    setBusy("nda");
    const result = await acceptNda(api, projectId);
    setBusy(null);
    if (!result.ok) return toast({ title: "Couldn't record the NDA", description: result.error.message, tone: "error" });
    toast({ title: "NDA accepted", description: "GitHub emails you an invitation to the repository.", tone: "success" });
    onChanged();
  };

  const join = async () => {
    setBusy("join");
    const result = await joinRepository(api, projectId);
    setBusy(null);
    if (!result.ok) return toast({ title: "Couldn't join the repository", description: result.error.message, tone: "error" });
    toast({ ...JOINED[result.data.result], tone: result.data.result === "requested" ? "info" : "success" });
    onChanged();
  };

  const sync = async () => {
    setBusy("sync");
    const result = await syncAccess(api, projectId);
    setBusy(null);
    if (!result.ok) return toast({ title: "Couldn't sync access", description: result.error.message, tone: "error" });
    const changes = result.data.changes;
    toast({
      title: changes.length ? `Updated ${changes.length} access ${changes.length === 1 ? "change" : "changes"}` : "Access already matches the team",
      tone: "success",
    });
    onChanged();
  };

  const joinButton = (label: string, Icon: typeof UserPlusIcon, variant: "default" | "outline") =>
    can("join_repository") ? (
      <Button size="sm" variant={variant} onClick={join} disabled={busy !== null}>
        {busy === "join" ? <LoaderCircleIcon className="animate-spin" aria-hidden /> : <Icon aria-hidden />}
        {label}
      </Button>
    ) : null;

  return (
    <div className="space-y-4">
      {page.nda.required && !page.nda.accepted ? (
        <div className="space-y-2 rounded-lg border p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <FileSignatureIcon className="size-4" aria-hidden /> Non-disclosure agreement ({page.nda.version})
          </p>
          <p className="text-sm text-muted-foreground">
            Terms: <em>{page.nda.text}</em>. You get repository access only after accepting it, and keep the client&apos;s code private.
          </p>
          <Button onClick={accept} disabled={busy !== null} size="sm">
            {busy === "nda" ? <LoaderCircleIcon className="animate-spin" aria-hidden /> : null}
            I accept the NDA
          </Button>
        </div>
      ) : null}

      {page.needs_github_login ? (
        <p className="text-sm text-muted-foreground">
          Add your GitHub username to your portfolio so the team can invite you.{" "}
          <Link className="underline underline-offset-2" href="/developers/me/edit">
            Edit your portfolio
          </Link>
        </p>
      ) : null}

      {page.nda.required && page.nda.accepted && login ? (
        <div className="space-y-2">
          {state === "joined" && page.my_access ? (
            <p className="flex items-center gap-1.5 text-sm">
              <ShieldCheckIcon className="size-4 text-success" aria-hidden />
              You&apos;re in the repository: {ACCESS_LABEL[page.my_access]} as @{login}.
            </p>
          ) : state === "invited" ? (
            <>
              <p className="flex items-center gap-1.5 text-sm">
                <MailIcon className="size-4 text-muted-foreground" aria-hidden />
                GitHub sent @{login} an invitation{page.my_access ? ` (${ACCESS_LABEL[page.my_access]})` : ""}. Accept it to start working.
              </p>
              <div className="flex flex-wrap gap-2">
                {page.invitation_url ? (
                  <Button asChild size="sm">
                    <a href={page.invitation_url} target="_blank" rel="noreferrer">
                      <ExternalLinkIcon aria-hidden data-icon="inline-start" />
                      Accept the invitation on GitHub
                    </a>
                  </Button>
                ) : null}
                {joinButton("Didn't get it? Send it again", RefreshCwIcon, "outline")}
              </div>
            </>
          ) : state === "requested" ? (
            <>
              <p className="flex items-start gap-1.5 text-sm">
                <ShieldAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                GitHub didn&apos;t let NextNode invite @{login}: the owner&apos;s settings don&apos;t allow outside collaborators.
                The repository admin and the client have been asked to add you.
              </p>
              {joinButton("Try joining again", RefreshCwIcon, "outline")}
            </>
          ) : can("join_repository") ? (
            <>
              <p className="text-sm text-muted-foreground">You&apos;re not in the repository yet.</p>
              {joinButton("Join the repository", UserPlusIcon, "default")}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">NDA accepted. Repository access isn&apos;t open for this project right now.</p>
          )}
        </div>
      ) : null}

      {can("sync_access") ? (
        <Button variant="outline" size="sm" onClick={sync} disabled={busy !== null}>
          {busy === "sync" ? <LoaderCircleIcon className="animate-spin" aria-hidden /> : <RefreshCwIcon aria-hidden />}
          Sync access with the team now
        </Button>
      ) : null}
    </div>
  );
}
