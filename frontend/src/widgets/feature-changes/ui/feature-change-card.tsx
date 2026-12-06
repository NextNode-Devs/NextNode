"use client";

import { ChevronDownIcon, MinusIcon, PlusIcon } from "lucide-react";
import { useId } from "react";

import { featureStatusLabel, KIND_LABEL, type FeatureChange, type FeatureViewerRole } from "@/entities/feature-change";
import { DecideFeatureChange } from "@/features/decide-feature-change";
import type { BrowserApi } from "@/shared/api/browser-client";
import { formatMomentDate } from "@/shared/lib/format-date";
import { cn } from "@/shared/lib/utils";
import { PrototypeBadge } from "@/shared/ui/molecules/prototype-badge";
import { Badge } from "@/shared/ui/shadcn/badge";
import { Card, CardContent } from "@/shared/ui/shadcn/card";

type Props = {
  change: FeatureChange;
  role: FeatureViewerRole;
  canDecide: boolean;
  expanded: boolean;
  onToggle: () => void;
  onDecided: (change: FeatureChange) => void;
  api?: BrowserApi;
};

const STATUS_VARIANT = { proposed: "secondary", accepted: "default", declined: "destructive" } as const;

/** One requested change: what, when, its status and, once opened, the decision and the Lead's buttons. */
export function FeatureChangeCard({ change, role, canDecide, expanded, onToggle, onDecided, api }: Props) {
  const detailsId = useId();
  const KindIcon = change.kind === "add" ? PlusIcon : MinusIcon;
  const date = formatMomentDate(change.created_at);

  return (
    <Card className={cn(change.is_new && "border-primary/60")}>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline">
            <KindIcon aria-hidden data-icon="inline-start" />
            {KIND_LABEL[change.kind]}
          </Badge>
          <Badge variant={STATUS_VARIANT[change.status]}>{featureStatusLabel(change.status, role)}</Badge>
          {change.is_new ? <Badge>New</Badge> : null}
          <time dateTime={change.created_at} className="ml-auto text-xs text-muted-foreground">
            {date}
          </time>
        </div>
        <p className={cn("text-sm break-words whitespace-pre-line", !expanded && "line-clamp-2")}>{change.text}</p>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={detailsId}
          className="inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronDownIcon className={cn("size-4 transition-transform motion-reduce:transition-none", expanded && "rotate-180")} aria-hidden />
          {expanded ? "Hide details" : "Open"}
          <span className="sr-only">
            : {KIND_LABEL[change.kind].toLowerCase()} change from {date}
          </span>
        </button>
        {expanded ? (
          <div id={detailsId} className="space-y-3 border-t pt-3 text-sm">
            <p className="text-muted-foreground">
              Asked by {change.proposed_by_name} on {date}.
            </p>
            {change.status === "accepted" ? (
              <div className="space-y-2">
                <p>
                  {change.decided_by_name} accepted this on {formatMomentDate(change.decided_at)}.
                </p>
                <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
                  <PrototypeBadge label="Planned" />
                  A revised offer for this change is planned. Until then, the signed offer, milestones and payments
                  stay as they are.
                </p>
              </div>
            ) : change.status === "declined" ? (
              <p>
                {change.decided_by_name} declined this on {formatMomentDate(change.decided_at)}. Reason:{" "}
                <span className="italic">{change.decline_reason}</span>
              </p>
            ) : canDecide ? (
              <DecideFeatureChange change={change} onDecided={onDecided} api={api} />
            ) : (
              <p className="text-muted-foreground">
                {role === "client"
                  ? "The Team Lead will accept or decline this. You'll get a notification."
                  : "Waiting for the Team Lead to accept or decline this."}
              </p>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
