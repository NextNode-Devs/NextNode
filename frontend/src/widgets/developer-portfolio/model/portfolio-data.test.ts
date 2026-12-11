import { describe, expect, it } from "vitest";

import { initialsOf, isWebLink, linkLabel, paragraphs } from "./portfolio-data";

describe("portfolio helpers", () => {
  it("makes initials from the first and last name", () => {
    expect(initialsOf("Alex Morgan")).toBe("AM");
    expect(initialsOf("ada lovelace byron")).toBe("AB");
    expect(initialsOf("Grace")).toBe("G");
    expect(initialsOf("  ")).toBe("?");
  });

  it("only treats http(s) links as links", () => {
    expect(isWebLink("https://ada.dev")).toBe(true);
    expect(isWebLink("javascript:alert(1)")).toBe(false);
    expect(isWebLink(null)).toBe(false);
  });

  it("shortens a link for display", () => {
    expect(linkLabel("https://www.github.com/ada/engine/")).toBe("github.com/ada/engine");
    expect(linkLabel("not a link")).toBe("not a link");
  });

  it("splits a bio into paragraphs on blank lines", () => {
    expect(paragraphs("One.\n\n  Two.\nStill two.\n\n\n")).toEqual(["One.", "Two.\nStill two."]);
  });
});
