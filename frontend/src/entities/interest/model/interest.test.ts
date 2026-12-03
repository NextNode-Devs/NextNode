import { describe, expect, it } from "vitest";

import { interestStatusText, type InterestRequest } from "./interest";

const CLIENT = 9;
const DEV = 2;

const request = (overrides: Partial<InterestRequest> = {}): InterestRequest => ({
  id: 5,
  project_id: 7,
  project_title: "Habit tracker",
  client: { account_id: CLIENT, name: "Grace" },
  developer: { account_id: DEV, name: "Linus" },
  lead: { account_id: 1, name: "Ada" },
  message: "Can I buy this?",
  status: "pending",
  lead_in_conversation: false,
  conversation_id: null,
  created_at: null,
  handover: null,
  actions: [],
  ...overrides,
});

describe("interestStatusText", () => {
  it("tells each side where the request stands", () => {
    expect(interestStatusText(request(), CLIENT)).toBe("Waiting for Linus to answer your request.");
    expect(interestStatusText(request(), DEV)).toBe("Grace is interested in this project.");
    expect(interestStatusText(request({ status: "accepted" }), DEV)).toMatch(/Bring them into this conversation/);
  });

  it("follows the handover", () => {
    const offered = request({
      status: "accepted",
      lead_in_conversation: true,
      handover: { id: 1, status: "offered", price_cents: 250_000, offered_at: null, decided_at: null },
    });
    expect(interestStatusText(offered, CLIENT)).toBe("The Team Lead offered to hand this project over to you.");
    const done = request({
      status: "accepted",
      lead_in_conversation: true,
      handover: { id: 1, status: "accepted", price_cents: 250_000, offered_at: null, decided_at: null },
    });
    expect(interestStatusText(done, CLIENT)).toMatch(/The project is yours now/);
  });
});
