"use client";

import { ExternalLinkIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { getRepository, gettingStarted, repositorySummary, type RepositoryPage } from "@/entities/repository";
import { useApiClient, type BrowserApi } from "@/shared/api/browser-client";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";

import { GettingStartedChecklist } from "./getting-started-checklist";
import { LatestPreview } from "./latest-preview";
import { RepositoryAccess } from "./repository-access";
import { RepositoryActivity } from "./repository-activity";
import { RepositorySetup } from "./repository-setup";

type Load = { state: "loading" } | { state: "ready"; page: RepositoryPage } | { state: "error"; message: string };

/** The project's code on GitHub (#199): setup, the viewer's access and what GitHub reported. */
export function ProjectRepository({ projectId, api: injected }: { projectId: string; api?: BrowserApi }) {
  const browserApi = useApiClient();
  const api = injected ?? browserApi;
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const refresh = () => setAttempt((n) => n + 1);

  useEffect(() => {
    let live = true;
    getRepository(api, projectId).then((result) => {
      if (!live) return;
      setLoad(result.ok ? { state: "ready", page: result.data } : { state: "error", message: result.error.message });
    });
    return () => {
      live = false;
    };
  }, [api, projectId, attempt]);

  if (load.state === "loading") {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading the repository">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (load.state === "error") {
    return (
      <StateCard
        title="Couldn't load the repository"
        message={load.message}
        action={<Button variant="outline" onClick={refresh}>Try again</Button>}
      />
    );
  }

  const { page } = load;
  const repo = page.repository;
  const steps = gettingStarted(page);
  return (
    <div className="space-y-4">
      {steps ? <GettingStartedChecklist steps={steps} /> : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <h2>Where the code lives</h2>
          </CardTitle>
          <CardDescription>{repositorySummary(page)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {repo && repo.connected ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <Button asChild variant="outline" size="sm">
                <a href={repo.html_url} target="_blank" rel="noreferrer">
                  <ExternalLinkIcon aria-hidden data-icon="inline-start" />
                  Open {repo.full_name}
                </a>
              </Button>
              {repo.repo_admin ? <span className="text-muted-foreground">Repository admin: {repo.repo_admin.display_name}</span> : null}
              {repo.transfer_to ? <span className="text-muted-foreground">Transfer to {repo.transfer_to} waiting for GitHub</span> : null}
            </div>
          ) : page.configured ? (
            <RepositorySetup api={api} page={page} projectId={projectId} onChanged={refresh} />
          ) : null}
          <LatestPreview preview={page.latest_preview} />
          {repo && repo.connected ? <RepositoryAccess api={api} page={page} projectId={projectId} onChanged={refresh} /> : null}
        </CardContent>
      </Card>

      {repo ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              <h2>Progress on GitHub</h2>
            </CardTitle>
            <CardDescription>Tests, merged work and previews, as GitHub reports them.</CardDescription>
          </CardHeader>
          <CardContent>
            <RepositoryActivity activity={page.activity} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
