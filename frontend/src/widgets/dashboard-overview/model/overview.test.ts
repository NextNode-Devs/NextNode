import { describe, expect, it, vi } from "vitest";

import { getDashboard } from "../api/get-dashboard";
import { byRole, milestoneStatusText, percentDone, roleOptions, type ProjectProgress } from "./overview";

describe("getDashboard", () => {
  it("reads the one dashboard endpoint", async () => {
    const answer = { ok: true, data: { projects: [], attention: [], conversations: [] } };
    const get = vi.fn().mockResolvedValue(answer);
    expect(await getDashboard({ get })).toBe(answer);
    expect(get).toHaveBeenCalledWith("/api/dashboard/");
  });
});

describe("roleOptions", () => {
  it("lists only the roles the viewer holds, in order, with how many projects", () => {
    expect(roleOptions([{ role: "member" }, { role: "lead" }, { role: "member" }])).toEqual([
      { role: "lead", count: 1 },
      { role: "member", count: 2 },
    ]);
    expect(roleOptions([])).toEqual([]);
  });
});

describe("byRole", () => {
  const lead = { id: 1, role: "lead" as const };
  const invitation = { id: 2, role: null };

  it("keeps everything for All, and only that role otherwise; an invitation has no role yet", () => {
    expect(byRole([lead, invitation], "all")).toEqual([lead, invitation]);
    expect(byRole([lead, invitation], "lead")).toEqual([lead]);
    expect(byRole([lead, invitation], "member")).toEqual([]);
  });
});

describe("milestoneStatusText", () => {
  it("uses the client's words for work waiting on them", () => {
    expect(milestoneStatusText("under_review", "client")).toBe("Waiting for your check");
    expect(milestoneStatusText("under_review", "lead")).toBe("Under review");
    expect(milestoneStatusText("in_progress", "client")).toBe("In progress");
  });
});

describe("percentDone", () => {
  const progress = (milestones_done: number, milestones_total: number): ProjectProgress => ({
    milestones_done,
    milestones_total,
    next_milestone: null,
    paid_cents: 0,
    total_cents: 1,
  });

  it("rounds, and copes with no milestones", () => {
    expect(percentDone(progress(1, 3))).toBe(33);
    expect(percentDone(progress(3, 3))).toBe(100);
    expect(percentDone(progress(0, 0))).toBe(0);
  });
});
