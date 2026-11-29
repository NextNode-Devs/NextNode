"use client";

import { FileSignatureIcon, LoaderCircleIcon, RefreshCwIcon, ShieldCheckIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { ACCESS_LABEL, acceptNda, syncAccess, type RepositoryPage } from "@/entities/repository";
import type { BrowserApi } from "@/shared/api/browser-client";
import { toast } from "@/shared/lib/toast";
import { Button } from "@/shared/ui/shadcn/button";

type Props = { api: BrowserApi; page: RepositoryPage; projectId: string; onChanged: () => void };

/** The viewer's own access: the NDA first, then what GitHub access they have; the admin's re-sync. */
export function RepositoryAccess({ api, page, projectId, onChanged }: Props) {
  const [busy, setBusy] = useState<"nda" | "sync" | null>(null);
  const can = (action: string) => page.actions.includes(action as never);

  const accept = async () => {
    setBusy("nda");
    const result = await acceptNda(api, projectId);
    setBusy(null);
    if (!result.ok) return toast({ title: "Couldn't record the NDA", description: result.error.message, tone: "error" });
    toast({ title: "NDA accepted", description: "GitHub emails you an invitation to the repository.", tone: "success" });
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

      {page.nda.required && page.nda.accepted && page.my_github_login ? (
        <p className="flex items-center gap-1.5 text-sm">
          <ShieldCheckIcon className="size-4 text-success" aria-hidden />
          {page.my_access
            ? `Your access: ${ACCESS_LABEL[page.my_access]} as @${page.my_github_login}. Accept GitHub's email invitation if you haven't.`
            : `NDA accepted. Access for @${page.my_github_login} is on its way.`}
        </p>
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
