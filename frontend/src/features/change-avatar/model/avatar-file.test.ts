import { describe, expect, it } from "vitest";

import { avatarFileProblem } from "./avatar-file";

describe("avatarFileProblem", () => {
  it("accepts common image types up to 10 MB", () => {
    expect(avatarFileProblem({ type: "image/png", size: 1000 })).toBeNull();
    expect(avatarFileProblem({ type: "image/jpeg", size: 10 * 1024 * 1024 })).toBeNull();
  });

  it("names what's wrong with anything else", () => {
    expect(avatarFileProblem({ type: "application/pdf", size: 1000 })).toMatch(/PNG, JPEG/);
    expect(avatarFileProblem({ type: "image/svg+xml", size: 1000 })).toMatch(/PNG, JPEG/);
    expect(avatarFileProblem({ type: "image/png", size: 10 * 1024 * 1024 + 1 })).toMatch(/10 MB/);
    expect(avatarFileProblem({ type: "image/png", size: 0 })).toMatch(/empty/);
  });
});
