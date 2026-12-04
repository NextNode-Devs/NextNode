/**
 * PROTOTYPE SAMPLE DATA (Phase 2, NN-17 #97): finishing a project. Only
 * prototype screens may import this; never a Phase 1 screen.
 */
import type { ProjectClosing } from "./closing";

/** Prototype only: the points in finishing a project a tester can switch between. */
export type ClosingSampleSituation = "milestones_open" | "awaiting_final_approval" | "archived";

export const CLOSING_SAMPLE_SITUATIONS: { value: ClosingSampleSituation; label: string }[] = [
  { value: "milestones_open", label: "Milestones still open" },
  { value: "awaiting_final_approval", label: "Ready for final approval" },
  { value: "archived", label: "Approved and archived" },
];

const CLOSING_MILESTONES = [
  { sequence: 1, title: "Designs and project setup", approved_at: "2026-12-04T14:05:00Z" },
  { sequence: 2, title: "Accounts and booking flow", approved_at: "2026-12-18T21:00:00Z" },
  { sequence: 3, title: "Payments and notifications", approved_at: "2027-01-07T21:00:00Z" },
  { sequence: 4, title: "Launch and handover", approved_at: "2027-01-21T21:00:00Z" },
];

/**
 * The clinic booking app (CAD 6,000, 20 % deposit), matching the planned
 * payments in `entities/payment`. `confidential` is a sample flag (NN-41).
 */
export function sampleClosing(situation: ClosingSampleSituation, projectId: number, confidential = false): ProjectClosing {
  const base: ProjectClosing = {
    project_id: projectId,
    milestones: CLOSING_MILESTONES,
    currency: "CAD",
    total_cents: 600_000,
    deposit_cents: 120_000,
    final_payment_cents: 480_000,
    final_approved_at: null,
    archived_at: null,
    confidential,
  };
  switch (situation) {
    case "milestones_open":
      return {
        ...base,
        milestones: CLOSING_MILESTONES.map((m) => (m.sequence >= 3 ? { ...m, approved_at: null } : m)),
      };
    case "archived":
      return { ...base, final_approved_at: "2027-01-22T16:30:00Z", archived_at: "2027-01-22T16:30:00Z" };
    case "awaiting_final_approval":
    default:
      return base;
  }
}

/** One message in an archived conversation (read-only preview). */
export type ArchivedMessage = { id: number; author_name: string; body: string; sent_at: string };

export type ArchivedConversation = {
  id: string;
  title: string;
  /** Who was in it, in words: "Client and Team Lead", "Team only". */
  audience: string;
  messages: ArchivedMessage[];
};

/** Prototype only: the archived project's conversations, kept read-only. */
export const SAMPLE_ARCHIVED_CONVERSATIONS: ArchivedConversation[] = [
  {
    id: "client-lead",
    title: "Client and Team Lead",
    audience: "Grace (client) and Ada (Team Lead)",
    messages: [
      { id: 1, author_name: "Ada", body: "Launch is done and the handover notes are in Documents.", sent_at: "2027-01-21T20:10:00Z" },
      { id: 2, author_name: "Grace", body: "Thank you all. Approving everything now.", sent_at: "2027-01-22T16:25:00Z" },
    ],
  },
  {
    id: "team",
    title: "Team chat",
    audience: "The team (the client is not part of it)",
    messages: [
      { id: 3, author_name: "Margaret", body: "Production deploy is green.", sent_at: "2027-01-21T18:40:00Z" },
      { id: 4, author_name: "Lee", body: "Great working with everyone!", sent_at: "2027-01-22T17:05:00Z" },
    ],
  },
];
