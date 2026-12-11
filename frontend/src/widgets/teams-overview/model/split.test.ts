import { describe, expect, it } from "vitest";

import type { MyLeadCandidacy } from "@/entities/lead-candidacy";
import type { MyProject } from "@/entities/project";
import type { MyTeamCandidacy } from "@/entities/team";

import { splitForDeveloper, tabOf, waiting } from "./split";

const project = (id: number, kind: "client" | "developer", my_role: MyProject["my_role"]) =>
  ({ project: { id, kind, title: `P${id}` }, my_role }) as unknown as MyProject;

const lead = (id: string, status: MyLeadCandidacy["status"]) =>
  ({ candidacy_id: id, status, kind: status === "invited" ? "invitation" : "application" }) as MyLeadCandidacy;

const join = (id: string, project_kind: "client" | "developer", status = "pending", accept = false) =>
  ({ candidacy_id: id, project_kind, status, actions: { accept } }) as unknown as MyTeamCandidacy;

describe("splitForDeveloper", () => {
  const split = splitForDeveloper(
    [project(1, "client", "lead"), project(2, "developer", "member"), project(3, "developer", "owner")],
    [lead("a", "declined"), lead("b", "invited")],
    [join("x", "client", "accepted"), join("y", "developer", "pending", true), join("z", "client")],
  );

  it("files teams by the kind of project, and the viewer's own ideas under My projects", () => {
    expect(split.client.teams.map((p) => p.project.id)).toEqual([1]);
    expect(split.developer.teams.map((p) => p.project.id)).toEqual([2]);
    expect(split.mine.teams.map((p) => p.project.id)).toEqual([3]);
  });

  it("keeps Hire Lead on client projects and files Hire Devs by kind, open ones first", () => {
    expect(split.client.lead.map((c) => c.candidacy_id)).toEqual(["b", "a"]);
    expect(split.developer.lead).toEqual([]);
    expect(split.client.join.map((c) => c.candidacy_id)).toEqual(["z", "x"]);
    expect(split.developer.join.map((c) => c.candidacy_id)).toEqual(["y"]);
  });

  it("counts what waits on the viewer", () => {
    expect(waiting(split.client)).toBe(1);
    expect(waiting(split.developer)).toBe(1);
    expect(waiting(split.mine)).toBe(0);
  });
});

describe("tabOf", () => {
  it("reads a known tab and falls back to client projects", () => {
    expect(tabOf("mine")).toBe("mine");
    expect(tabOf("nope")).toBe("client");
    expect(tabOf(undefined)).toBe("client");
  });
});
