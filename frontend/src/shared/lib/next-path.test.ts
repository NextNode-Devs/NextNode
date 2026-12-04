import { describe, expect, it } from "vitest";

import { safeNextPath, signUpUrl } from "./next-path";

describe("safeNextPath", () => {
  it("keeps paths inside the app, with their query", () => {
    expect(safeNextPath("/projects/4")).toBe("/projects/4");
    expect(safeNextPath("/developers?q=react")).toBe("/developers?q=react");
  });

  it("refuses other sites, odd values and the sign-in pages themselves", () => {
    for (const value of ["https://evil.example", "//evil.example", "/\\evil", "projects", "", null, 4]) {
      expect(safeNextPath(value)).toBeNull();
    }
    for (const value of ["/sign-in", "/sign-up/verify", "/onboarding?next=/x"]) {
      expect(safeNextPath(value)).toBeNull();
    }
  });
});

describe("signUpUrl", () => {
  it("goes through sign-up, then onboarding, then back to the page", () => {
    const url = new URL(signUpUrl("/projects/4?tab=team"), "http://localhost");
    expect(url.pathname).toBe("/sign-up");
    const onboarding = new URL(url.searchParams.get("redirect_url")!, "http://localhost");
    expect(onboarding.pathname).toBe("/onboarding");
    expect(onboarding.searchParams.get("next")).toBe("/projects/4?tab=team");
  });
});
