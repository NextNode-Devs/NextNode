import { describe, expect, it } from "vitest";

import type { AttentionItem, ProjectStatus } from "@/entities/project";

import { clientNextStep } from "./next-step";
import type { OverviewProject, ProjectProgress } from "./overview";

const item = (status: ProjectStatus, over: Partial<OverviewProject> = {}): OverviewProject => ({
  project: { id: 4, kind: "client", status, title: "Clinic booking app" },
  role: "client",
  has_access: true,
  needs_lead: false,
  progress: null,
  latest_update: null,
  ...over,
});
const waiting = (kind: AttentionItem["kind"], project_id = 4): AttentionItem => ({
  id: `${kind}-${project_id}`,
  kind,
  project_id,
  project_title: "Clinic booking app",
  role: "client",
  text: "",
  action_label: "Do it",
  link: `/there/${project_id}`,
});
const paid = (paid_cents: number): ProjectProgress => ({
  milestones_done: 1,
  milestones_total: 1,
  next_milestone: null,
  paid_cents,
  total_cents: 300_000,
});

describe("clientNextStep", () => {
  it("puts what waits on the client first, with the server's link", () => {
    expect(clientNextStep(item("InProgress"), [waiting("review_milestone")])).toEqual({
      text: "Check the finished milestone. Approve it, or ask for changes.",
      action: { label: "Do it", href: "/there/4" },
    });
    expect(clientNextStep(item("OfferSent"), [waiting("review_offer")]).text).toMatch(/^Read the Team Lead's offer/);
    expect(clientNextStep(item("Posted", { needs_lead: true }), [waiting("applicants_waiting")]).text).toBe(
      "Choose a developer to lead your project.",
    );
  });

  it("ignores another project's items", () => {
    expect(clientNextStep(item("InProgress"), [waiting("review_milestone", 5)]).action).toBeUndefined();
  });

  it("follows the project from posted to paid", () => {
    const step = (status: ProjectStatus, over?: Partial<OverviewProject>) => clientNextStep(item(status, over), []);
    expect(step("Posted", { needs_lead: true }).action?.href).toBe("/developers");
    expect(step("Posted").text).toMatch(/Your Team Lead is getting the team/);
    expect(step("OfferSent").text).toMatch(/new offer/);
    expect(step("Assigned").action).toEqual({ label: "Pay the deposit", href: "/projects/4" });
    expect(step("Assigned", { progress: paid(60_000) }).action).toBeUndefined();
    expect(step("InProgress").text).toMatch(/ready for your check/);
    expect(step("Completed").action?.href).toBe("/projects/4/final-approval");
    expect(step("Archived", { progress: paid(60_000) })).toEqual({
      text: "The project is finished. Pay the final payment of CAD 2,400.00.",
      action: { label: "See payments", href: "/projects/4/payments" },
    });
    expect(step("Archived", { progress: paid(300_000) })).toEqual({ text: "Nothing left to do. The project is finished and paid." });
    expect(step("Archived").action?.href).toBe("/projects/4/payments");
    expect(step("Closed").action).toBeUndefined();
  });

  it("never uses the words the glossary replaces", () => {
    const statuses: ProjectStatus[] = ["Posted", "OfferSent", "Assigned", "InProgress", "Completed", "Archived", "Closed"];
    for (const status of statuses) {
      for (const needs_lead of [true, false]) {
        expect(clientNextStep(item(status, { needs_lead }), []).text).not.toMatch(/repository|tech stack|under review|milestone status|release/i);
      }
    }
  });
});
