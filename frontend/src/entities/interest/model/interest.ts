/**
 * Mirrors `/api/projects/{id}/interest/`, `/api/interest/{id}/` and the
 * handover endpoints (NN-43, #186). A client who likes a developer's own project
 * writes to someone on its team; once they agree, only the Team Lead hands the
 * project over, and the client accepts it.
 */

export type InterestStatus = "pending" | "accepted" | "declined";
export type HandoverStatus = "offered" | "accepted" | "declined" | "withdrawn";

/** What the viewer can do; the server checks each again. */
export type InterestAction =
  | "accept"
  | "decline"
  | "request_lead"
  | "hand_over"
  | "accept_handover"
  | "decline_handover"
  | "withdraw_handover";

export type Person = { account_id: number; name: string };

export type Handover = {
  id: number;
  status: HandoverStatus;
  price_cents: number;
  offered_at: string | null;
  decided_at: string | null;
};

export type InterestRequest = {
  id: number;
  project_id: number;
  project_title: string;
  client: Person;
  developer: Person;
  lead: Person | null;
  message: string;
  status: InterestStatus;
  lead_in_conversation: boolean;
  conversation_id: string | null;
  created_at: string | null;
  handover: Handover | null;
  actions: InterestAction[];
};

/** The "Interested" card on a developer project's page. */
export type InterestPanel = {
  project_id: number;
  viewer: "client" | "team" | "other";
  can_send: boolean;
  reason: string | null;
  /** Who a client can write to; the Team Lead first. */
  team: Person[];
  mine: InterestRequest | null;
  incoming: InterestRequest[];
};

/** Same limit as the backend (`MESSAGE_MAX`). */
export const INTEREST_MESSAGE_MAX = 1000;

export const can = (request: InterestRequest, action: InterestAction) => request.actions.includes(action);

/** One plain sentence on where the request stands, for the person reading it. */
export function interestStatusText(request: InterestRequest, myAccountId: number): string {
  const client = myAccountId === request.client.account_id;
  const handover = request.handover;
  if (handover?.status === "accepted") {
    return client ? "The project is yours now. Next, the Team Lead sends you an offer." : "The client accepted the handover. The project is now a client project.";
  }
  if (handover?.status === "offered") {
    return client
      ? "The Team Lead offered to hand this project over to you."
      : `Waiting for ${request.client.name} to accept the handover.`;
  }
  if (request.status === "pending") {
    return client ? `Waiting for ${request.developer.name} to answer your request.` : `${request.client.name} is interested in this project.`;
  }
  if (request.status === "declined") {
    return client ? `${request.developer.name} declined your request.` : "You declined this request.";
  }
  if (!request.lead_in_conversation) {
    return client
      ? "Only the Team Lead can hand this project over. The developer can bring them into this conversation."
      : "Only the Team Lead can hand this project over. Bring them into this conversation when you're ready.";
  }
  return client
    ? "Agree on the work and the price here. The Team Lead then offers to hand the project over."
    : "Agree on the work and the price here, then the Team Lead hands the project over.";
}
