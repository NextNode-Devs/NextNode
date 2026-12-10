import { ACCOUNT_STATUS_LABEL, isAway, type AccountStatus } from "@/shared/lib/account-status";

/** Mirrors `/api/conversations/` (#4). Ids are UUID strings; message ids are numbers. */
export type SubjectKind =
  | "lead_application"
  | "lead_invitation"
  | "team_candidacy"
  | "project_workspace"
  | "project_interest"
  | "dev_test";

/** `account_status` (NN-48): deactivated people are labelled; deleted ones are named "NextNode User". */
export type Participant = { account_id: number; display_name: string; account_status?: AccountStatus };

export type Message = {
  id: number;
  conversation_id: string;
  author_id: number;
  body: string;
  created_at: string | null;
};

export type Conversation = {
  id: string;
  subject_kind: SubjectKind;
  subject_id: string;
  status: "open" | "closed";
  close_reason: string | null;
  created_at: string | null;
  closed_at: string | null;
  participants: Participant[];
  last_message: Message | null;
  unread_count: number;
};

/** Same limit as the backend (`MESSAGE_MAX`). */
export const MESSAGE_MAX = 4000;

export const SUBJECT_LABEL: Record<SubjectKind, string> = {
  lead_application: "Application to lead",
  lead_invitation: "Invitation to lead",
  team_candidacy: "Joining a team",
  project_workspace: "Team workspace",
  project_interest: "About buying a project",
  dev_test: "Test conversation (development)",
};

/** A team's chat (everyone on the project); every other conversation is between two people. */
export const isGroupChat = (conversation: Pick<Conversation, "subject_kind">) =>
  conversation.subject_kind === "project_workspace";

/** The person on the other side, as the viewer sees the conversation. */
export function otherParticipant(conversation: Conversation, myAccountId: number): Participant {
  return (
    conversation.participants.find((p) => p.account_id !== myAccountId) ??
    conversation.participants[0] ?? { account_id: 0, display_name: "Unknown" }
  );
}

export function nameOf(conversation: Conversation, accountId: number): string {
  return conversation.participants.find((p) => p.account_id === accountId)?.display_name ?? "Former member";
}

/** "Deactivated" for someone who deactivated their account (NN-48), otherwise nothing. */
export function statusLabelOf(participant: Participant): string | null {
  return ACCOUNT_STATUS_LABEL[participant.account_status ?? "active"];
}

/**
 * Why the viewer can't write here, or null (NN-48): in a one-to-one conversation,
 * the other person deactivated or deleted their account. Team chats stay open.
 */
export function awayNotice(conversation: Conversation, myAccountId: number): string | null {
  if (conversation.subject_kind === "project_workspace") return null;
  const other = otherParticipant(conversation, myAccountId);
  if (!isAway(other.account_status)) return null;
  return other.account_status === "deleted"
    ? "This person deleted their account. You can still read this conversation, but no new messages can be sent."
    : `${other.display_name} has deactivated their account. You can read this conversation, but new messages can't be sent until they return.`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isConversationId(value: string): boolean {
  return UUID.test(value);
}
