/** Feature changes after signing (NN-46): mirrors `GET /api/projects/{id}/feature-changes/`. */

export type FeatureChangeKind = "add" | "remove";
export type FeatureChangeStatus = "proposed" | "accepted" | "declined";
export type FeatureViewerRole = "client" | "lead" | "member";

export type FeatureChange = {
  id: number;
  project_id: number;
  kind: FeatureChangeKind;
  text: string;
  status: FeatureChangeStatus;
  proposed_by_name: string;
  created_at: string;
  decided_by_name: string | null;
  decided_at: string | null;
  decline_reason: string | null;
  /** "planned" once accepted: the revised offer is not built yet. */
  revised_offer: "planned" | null;
  /** The viewer hasn't opened it yet. */
  is_new: boolean;
};

export type FeatureBoard = {
  project_id: number;
  viewer_role: FeatureViewerRole;
  takes_changes: boolean;
  closed_message: string | null;
  can_propose: boolean;
  can_decide: boolean;
  new_count: number;
  changes: FeatureChange[];
};

export type ProposeFeatureChangeBody = { kind: FeatureChangeKind; text: string };

/** The server's limits, repeated so the form can say so before sending. */
export const FEATURE_CHANGE_LIMITS = { textMin: 5, textMax: 1000, reasonMax: 500 } as const;

export const KIND_LABEL: Record<FeatureChangeKind, string> = { add: "Add", remove: "Remove" };

/** The status in the viewer's words: the client waits for the Team Lead; the team sees the decision to make. */
export function featureStatusLabel(status: FeatureChangeStatus, role: FeatureViewerRole): string {
  if (status === "accepted") return "Accepted";
  if (status === "declined") return "Declined";
  return role === "client" ? "Waiting for the Team Lead" : "Needs the Team Lead's answer";
}
