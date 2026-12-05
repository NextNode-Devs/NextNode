import { describe, expect, it } from "vitest";

import { briefLockedNote } from "./brief-locked-note";

const lead = { account_id: 1, display_name: "Ada" };

describe("briefLockedNote", () => {
  it("names the hire while a client brief with a Lead is still Posted", () => {
    expect(briefLockedNote({ kind: "client", lead, status: "Posted" })).toBe(
      "Your brief is locked now that you've hired a Team Lead.",
    );
  });

  it("names the offer once the Team Lead has sent one, e.g. after a handover", () => {
    expect(briefLockedNote({ kind: "client", lead, status: "OfferSent" })).toBe(
      "Your brief is locked now that the Team Lead has sent you an offer.",
    );
  });

  it("names the status in plain words otherwise", () => {
    expect(briefLockedNote({ kind: "client", lead, status: "InProgress" })).toBe(
      "This project is in progress and can no longer be edited.",
    );
    expect(briefLockedNote({ kind: "developer", lead, status: "Completed" })).toBe(
      "This project is completed and can no longer be edited.",
    );
  });
});
