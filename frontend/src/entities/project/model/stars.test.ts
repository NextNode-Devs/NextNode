import { describe, expect, it } from "vitest";

import { cardStarText, starCountText } from "./stars";

describe("star wording", () => {
  it("names the count, and the viewer's own star separately", () => {
    expect(starCountText({ star_count: 0, starred_by_me: false })).toBe("No client stars yet");
    expect(starCountText({ star_count: 1, starred_by_me: false })).toBe("Starred by 1 client");
    expect(starCountText({ star_count: 12, starred_by_me: false })).toBe("Starred by 12 clients");
    expect(starCountText({ star_count: 1, starred_by_me: true })).toBe("Starred by you");
    expect(starCountText({ star_count: 2, starred_by_me: true })).toBe("Starred by you and 1 other client");
    expect(starCountText({ star_count: 13, starred_by_me: true })).toBe("Starred by you and 12 other clients");
  });

  it("hides the card line at 0", () => {
    expect(cardStarText(0)).toBeNull();
    expect(cardStarText(1)).toBe("1 client star");
    expect(cardStarText(12)).toBe("12 client stars");
  });
});
