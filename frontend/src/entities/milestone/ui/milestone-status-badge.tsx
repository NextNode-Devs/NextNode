import { Badge } from "@/shared/ui/shadcn/badge";

import { CLIENT_MILESTONE_STATUS_LABEL, MILESTONE_STATUS_LABEL, type MilestoneStatus } from "../model/milestone";

const VARIANT: Record<MilestoneStatus, "outline" | "secondary" | "default"> = {
  pending_deposit: "outline",
  not_started: "outline",
  in_progress: "secondary",
  under_review: "secondary",
  completed: "default",
};

/**
 * A milestone's work status, in words (never colour alone). `forClient` uses
 * the client wording (NN-50); screens that don't pass it are unchanged.
 */
export function MilestoneStatusBadge({ status, forClient = false }: { status: MilestoneStatus; forClient?: boolean }) {
  const label = (forClient ? CLIENT_MILESTONE_STATUS_LABEL : MILESTONE_STATUS_LABEL)[status];
  return <Badge variant={VARIANT[status]}>{label}</Badge>;
}
