import { describe, expect, it } from "vitest";

import { EMPTY_JOB_DRAFT, jobFieldErrors, validateJobDraft, type JobDraft } from "./draft";
import { jobStatusLabel, oneMonthAfter } from "./job";

const TODAY = "2026-12-07";
const GOOD: JobDraft = {
  title: "Fix the checkout bug",
  description: "The pay button fails on Safari.",
  skills: ["Django"],
  start_date: "2026-12-07",
  due_date: "2026-12-20",
};

describe("oneMonthAfter (the same rule as the API)", () => {
  it.each([
    ["2026-12-07", "2027-01-07"],
    ["2027-01-31", "2027-02-28"],
    ["2028-01-31", "2028-02-29"],
    ["2027-03-31", "2027-04-30"],
    ["2027-12-15", "2028-01-15"],
  ])("%s → %s", (start, expected) => expect(oneMonthAfter(start)).toBe(expected));
});

describe("validateJobDraft", () => {
  it("accepts a job that starts today and lasts exactly a month", () => {
    expect(validateJobDraft({ ...GOOD, due_date: "2027-01-07" }, TODAY)).toEqual({});
  });

  it("asks for every field", () => {
    expect(Object.keys(validateJobDraft(EMPTY_JOB_DRAFT, TODAY)).sort()).toEqual(
      ["description", "due_date", "skills", "start_date", "title"].sort(),
    );
  });

  it("refuses past dates", () => {
    expect(validateJobDraft({ ...GOOD, start_date: "2026-12-06" }, TODAY).start_date).toMatch(/past/);
    expect(validateJobDraft({ ...GOOD, start_date: "2026-12-01", due_date: "2026-12-06" }, TODAY).due_date).toMatch(/past/);
  });

  it("refuses a due date before the start, or more than one month after it", () => {
    expect(validateJobDraft({ ...GOOD, start_date: "2026-12-10", due_date: "2026-12-09" }, TODAY).due_date).toMatch(
      /before the start/,
    );
    expect(validateJobDraft({ ...GOOD, due_date: "2027-01-08" }, TODAY).due_date).toBe(
      "A job lasts at most one month: the latest due date is 2027-01-07.",
    );
  });

  it("refuses a title over the limit", () => {
    expect(validateJobDraft({ ...GOOD, title: "x".repeat(101) }, TODAY).title).toMatch(/at most 100/);
  });
});

describe("jobFieldErrors", () => {
  it("keeps the first message for each field the form has", () => {
    const error = { code: "VALIDATION_ERROR", message: "x", fields: { due_date: ["Too late.", "And more."], other: ["?"] } };
    expect(jobFieldErrors(error)).toEqual({ due_date: "Too late." });
  });
});

describe("jobStatusLabel", () => {
  it("uses the client wording (B7) for clients only", () => {
    expect(jobStatusLabel("submitted", true)).toBe("Waiting for your check");
    expect(jobStatusLabel("submitted", false)).toBe("Submitted");
    expect(jobStatusLabel("expired", true)).toBe("Expired");
  });
});
