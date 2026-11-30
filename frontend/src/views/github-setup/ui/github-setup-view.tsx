"use client";

import { CircleAlertIcon, LoaderCircleIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { completeInstall, forgetInstallState, recallInstallState } from "@/entities/repository";
import { useApiClient } from "@/shared/api/browser-client";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";

type Props = { installationId: string | null; state: string | null };

const INCOMPLETE = "This link from GitHub is incomplete. Start the install again from the project's Code page.";

/**
 * GitHub's Setup URL (#199): GitHub sends the client here after they install
 * the NextNode app. The server checks the signed ``state`` and the installation
 * with GitHub before trusting either, then we go back to the project.
 */
export function GitHubSetupView({ installationId, state }: Props) {
  const api = useApiClient();
  const router = useRouter();
  const [failure, setFailure] = useState<string | null>(null);
  const id = Number(installationId);
  const valid = Boolean(installationId) && Number.isInteger(id) && id >= 1;

  useEffect(() => {
    if (!valid) return;
    // GitHub drops ``state`` after a two-step check or when the app was already installed; use this tab's.
    const signed = state || recallInstallState();
    let live = true;
    const done = signed ? completeInstall(api, id, signed) : Promise.resolve(null);
    done.then((result) => {
      if (!live) return;
      if (result === null) setFailure(INCOMPLETE);
      else if (result.ok) {
        forgetInstallState();
        router.replace(`/projects/${result.data.project_id}/repository`);
      } else setFailure(result.error.message);
    });
    return () => {
      live = false;
    };
  }, [api, router, valid, id, state]);

  const error = valid ? failure : INCOMPLETE;

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-12 sm:px-6 sm:py-16">
      {error ? (
        <StateCard
          as="h1"
          icon={<CircleAlertIcon aria-hidden />}
          title="We couldn't finish connecting GitHub"
          message={error}
          action={
            <Button asChild variant="outline">
              <Link href="/dashboard">Go to your dashboard</Link>
            </Button>
          }
        />
      ) : (
        <p className="flex items-center gap-2 text-muted-foreground" role="status">
          <LoaderCircleIcon className="size-4 animate-spin" aria-hidden /> Connecting your GitHub account…
        </p>
      )}
    </main>
  );
}
