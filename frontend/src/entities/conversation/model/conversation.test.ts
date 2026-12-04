import { describe, expect, it } from "vitest";

import { awayNotice, statusLabelOf, type Conversation, type Participant } from "./conversation";

const ME: Participant = { account_id: 1, display_name: "Grace" };

const chat = (other: Participant, subject_kind: Conversation["subject_kind"] = "team_candidacy"): Conversation => ({
  id: "c1",
  subject_kind,
  subject_id: "s1",
  status: "open",
  close_reason: null,
  created_at: null,
  closed_at: null,
  participants: [ME, other],
  last_message: null,
  unread_count: 0,
});

describe("statusLabelOf (NN-48)", () => {
  it("labels deactivated people only", () => {
    expect(statusLabelOf({ ...ME, account_status: "inactive" })).toBe("Deactivated");
    expect(statusLabelOf(ME)).toBeNull();
    expect(statusLabelOf({ account_id: 2, display_name: "NextNode User", account_status: "deleted" })).toBeNull();
  });
});

describe("awayNotice (NN-48)", () => {
  it("makes a one-to-one chat read-only while the other person is away", () => {
    expect(awayNotice(chat({ account_id: 2, display_name: "Ada", account_status: "inactive" }), 1)).toMatch(
      /Ada has deactivated their account.*until they return/,
    );
    expect(awayNotice(chat({ account_id: 2, display_name: "NextNode User", account_status: "deleted" }), 1)).toMatch(
      /deleted their account/,
    );
    expect(awayNotice(chat({ account_id: 2, display_name: "Ada" }), 1)).toBeNull();
  });

  it("never closes a team chat", () => {
    const team = chat({ account_id: 2, display_name: "Ada", account_status: "inactive" }, "project_workspace");
    expect(awayNotice(team, 1)).toBeNull();
  });
});
