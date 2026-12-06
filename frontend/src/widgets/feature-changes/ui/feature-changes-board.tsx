"use client";

import { ListChecksIcon, LockIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { getFeatureBoard, openFeatureChange, type FeatureBoard, type FeatureChange } from "@/entities/feature-change";
import { ProposeFeatureChange } from "@/features/propose-feature-change";
import { useApiClient, type BrowserApi } from "@/shared/api/browser-client";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";

import { FeatureChangeCard } from "./feature-change-card";

type Props = {
  projectId: number;
  /** Injected in tests. */
  api?: BrowserApi;
};

type Load =
  | { state: "loading" }
  | { state: "denied"; message: string }
  | { state: "error"; message: string }
  | { state: "ready"; board: FeatureBoard };

/** The Features tab (NN-46): requirement changes the client asked for after signing, and the Lead's answers. */
export function FeatureChangesBoard({ projectId, api: injected }: Props) {
  const browserApi = useApiClient();
  const api = injected ?? browserApi;
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  useEffect(() => {
    let live = true;
    getFeatureBoard(api, projectId).then((result) => {
      if (!live) return;
      if (result.ok) return setLoad({ state: "ready", board: result.data });
      const denied = result.error.code === "NOT_FOUND" || result.error.code === "FORBIDDEN";
      setLoad({ state: denied ? "denied" : "error", message: result.error.message });
    });
    return () => {
      live = false;
    };
  }, [api, projectId, attempt]);

  const upsert = (change: FeatureChange, prepend = false) =>
    setLoad((current) => {
      if (current.state !== "ready") return current;
      const others = current.board.changes.filter((c) => c.id !== change.id);
      const changes = prepend ? [change, ...others] : current.board.changes.map((c) => (c.id === change.id ? change : c));
      return { state: "ready", board: { ...current.board, changes, new_count: changes.filter((c) => c.is_new).length } };
    });

  const toggle = (change: FeatureChange) => {
    const opening = !expanded.has(change.id);
    setExpanded((current) => {
      const next = new Set(current);
      if (opening) next.add(change.id);
      else next.delete(change.id);
      return next;
    });
    if (opening && change.is_new) {
      upsert({ ...change, is_new: false }); // at once; the server records it for this viewer only
      void openFeatureChange(api, change.id);
    }
  };

  if (load.state === "loading") {
    return (
      <div role="status" aria-label="Loading feature changes" className="space-y-3">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
    );
  }
  if (load.state === "denied") {
    return <StateCard icon={<LockIcon aria-hidden />} title="Only the client and team can see this" message={load.message} />;
  }
  if (load.state === "error") {
    return (
      <div role="alert" className="space-y-2 rounded-xl border p-4 text-sm">
        <p className="text-destructive">We couldn&apos;t load the feature changes. {load.message}</p>
        <Button size="sm" variant="outline" onClick={() => { setLoad({ state: "loading" }); setAttempt((n) => n + 1); }}>
          Try again
        </Button>
      </div>
    );
  }

  const { board } = load;
  const client = board.viewer_role === "client";
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
      <section aria-labelledby="feature-changes-heading" className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="feature-changes-heading" className="text-lg font-semibold">
            Feature changes
          </h2>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {board.new_count > 0 ? `${board.new_count} new` : "Nothing new"}
          </p>
        </div>
        {board.changes.length === 0 ? (
          <StateCard
            icon={<ListChecksIcon aria-hidden />}
            title="No feature changes yet"
            message={
              client
                ? "Need something added or removed after signing? Ask here and the Team Lead will answer."
                : "When the client asks to add or remove something, it shows here."
            }
          />
        ) : (
          <ul className="space-y-3">
            {board.changes.map((change) => (
              <li key={change.id}>
                <FeatureChangeCard
                  change={change}
                  role={board.viewer_role}
                  canDecide={board.can_decide}
                  expanded={expanded.has(change.id)}
                  onToggle={() => toggle(change)}
                  onDecided={(decided) => upsert(decided)}
                  api={injected}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <aside>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              <h2>{client ? "Ask for a change" : "How changes work"}</h2>
            </CardTitle>
            <CardDescription>
              {board.takes_changes
                ? "After the offer is signed, the client can ask to add or remove features. The Team Lead accepts or declines each one."
                : board.closed_message}
            </CardDescription>
          </CardHeader>
          {board.can_propose ? (
            <CardContent>
              <ProposeFeatureChange projectId={projectId} onProposed={(change) => upsert(change, true)} api={injected} />
            </CardContent>
          ) : null}
        </Card>
      </aside>
    </div>
  );
}
