import { describe, expect, it } from "vitest";

import { groupSkills, skillGroupOf } from "./skill-groups";

const s = (label: string) => ({ key: label.toLowerCase(), label });

describe("skill groups", () => {
  it("groups well-known skills whatever their case or spacing", () => {
    expect(skillGroupOf("Next.js")).toBe("frontend");
    expect(skillGroupOf("  django ")).toBe("backend");
    expect(skillGroupOf("PostgreSQL")).toBe("databases");
    expect(skillGroupOf("AWS")).toBe("tools");
    expect(skillGroupOf("Accessibility")).toBe("other");
  });

  it("keeps every skill, in a fixed group order, and leaves out empty groups", () => {
    const groups = groupSkills([s("Docker"), s("Haskell"), s("React"), s("TypeScript")]);
    expect(groups.map((g) => g.label)).toEqual(["Frontend", "Tools & Cloud", "Other"]);
    expect(groups[0].skills.map((x) => x.label)).toEqual(["React", "TypeScript"]);
    expect(groups.flatMap((g) => g.skills)).toHaveLength(4);
  });

  it("gives nothing for no skills", () => {
    expect(groupSkills([])).toEqual([]);
  });
});
