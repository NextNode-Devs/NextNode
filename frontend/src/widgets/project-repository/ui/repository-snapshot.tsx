"use client";

import { CheckCircle2Icon, ListChecksIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { getRepository, gettingStarted, type RepositoryPage } from "@/entities/repository";
import { useApiClient, type BrowserApi } from "@/shared/api/browser-client";

import { LatestPreview } from "./latest-preview";

/**
 * The project card's glance at the code (#199): "Try the latest version" for
 * everyone, and the viewer's getting-started progress when they're on the team.
 * Shows nothing while loading or when the repository can't be read: the card's
 * own link still works.
 */
export function RepositorySnapshot({ projectId, api: injected }: { projectId: string | number; api?: BrowserApi }) {
  const browserApi = useApiClient();
  const api = injected ?? browserApi;
  const [page, setPage] = useState<RepositoryPage | null>(null);

  useEffect(() => {
    let live = true;
    getRepository(api, String(projectId)).then((result) => {
      if (live && result.ok) setPage(result.data);
    });
    return () => {
      live = false;
    };
  }, [api, projectId]);

  if (!page) return null;
  const steps = gettingStarted(page);
  const done = steps?.filter((step) => step.done).length ?? 0;
  if (!page.latest_preview && !steps) return null;
  return (
    <div className="space-y-3">
      <LatestPreview preview={page.latest_preview} />
      {steps ? (
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          {done === steps.length ? (
            <CheckCircle2Icon className="size-4 text-success" aria-hidden />
          ) : (
            <ListChecksIcon className="size-4" aria-hidden />
          )}
          {done === steps.length ? "Getting started: all done" : `Getting started: ${done} of ${steps.length} done`}
        </p>
      ) : null}
    </div>
  );
}
