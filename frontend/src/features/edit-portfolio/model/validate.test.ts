import { describe, expect, it } from "vitest";

import { toRequestBody, type PortfolioDraft } from "./draft";
import { LINK_HINT, validateDraft } from "./validate";

const REPO = "https://github.com/ada/engine";
const draft = (changes: Partial<PortfolioDraft> = {}): PortfolioDraft => ({
  headline: "Full-stack developer",
  bio: "",
  github_username: "ada",
  skills: ["React"],
  projects: [{ key: "a", title: "Engine", repository_url: REPO, demo_url: "", role: "", description: "" }],
  resume_url: "",
  is_available: false,
  location: "",
  linkedin_url: "",
  website_url: "",
  experience: [],
  ...changes,
});
const project = (changes: object) => [
  { key: "a", title: "Engine", repository_url: REPO, demo_url: "", role: "", description: "", ...changes },
];
const entry = (changes: object = {}) => ({
  key: "e",
  kind: "work" as const,
  title: "Developer",
  organization: "",
  period: "",
  description: "",
  ...changes,
});

describe("validateDraft (mirrors the backend's portfolio rules)", () => {
  it("accepts a valid portfolio with optional links left blank", () => {
    expect(validateDraft(draft())).toEqual({});
  });

  it.each(["github.com/ada", "ftp://example.com/x", "javascript:alert(1)", "https://localhost", "https://exa mple.com"])(
    "refuses %s as a link, on the field it was typed in",
    (url) => {
      expect(validateDraft(draft({ projects: project({ demo_url: url }) }))).toEqual({ "projects.0.demo_url": LINK_HINT });
    },
  );

  it("needs a title and a repository link on every project", () => {
    expect(validateDraft(draft({ projects: project({ title: " ", repository_url: "" }) }))).toEqual({
      "projects.0.title": "Enter the project title.",
      "projects.0.repository_url": "Enter the repository link.",
    });
  });

  it("refuses over-long text and too many projects", () => {
    expect(validateDraft(draft({ headline: "h".repeat(121) })).headline).toBe("Use at most 120 characters.");
    expect(
      validateDraft(draft({ projects: project({ demo_url: `https://example.com/${"a".repeat(200)}` }) }))[
        "projects.0.demo_url"
      ],
    ).toBe("Use at most 200 characters.");
    // The résumé link is back on the form (9 Dec 2026), so it is checked like any other link.
    expect(validateDraft(draft({ resume_url: "not a link" }))).toEqual({ resume_url: LINK_HINT });
    const seven = project({}).flatMap((p) => Array.from({ length: 7 }, (_, i) => ({ ...p, key: `${i}` })));
    expect(validateDraft(draft({ projects: seven })).projects).toBe("Add at most 6 projects.");
  });

  it("needs a headline and at least one skill, and refuses a duplicate skill", () => {
    expect(validateDraft(draft({ headline: "", skills: [] }))).toEqual({
      headline: "Enter your headline.",
      skills: "Add at least one skill.",
    });
    expect(validateDraft(draft({ skills: ["React", "react"] })).skills).toBe("A skill is listed twice.");
  });

  it("checks the profile details: location, LinkedIn, website, project role and description", () => {
    expect(validateDraft(draft({ location: "x".repeat(81) })).location).toBe("Use at most 80 characters.");
    expect(validateDraft(draft({ linkedin_url: "https://example.com/ada" })).linkedin_url).toMatch(/LinkedIn profile link/);
    expect(validateDraft(draft({ linkedin_url: "https://www.linkedin.com/in/ada" }))).toEqual({});
    expect(validateDraft(draft({ website_url: "javascript:alert(1)" })).website_url).toBe(LINK_HINT);
    expect(validateDraft(draft({ projects: project({ role: "r".repeat(61), description: "d".repeat(301) }) }))).toEqual({
      "projects.0.role": "Use at most 60 characters.",
      "projects.0.description": "Use at most 300 characters.",
    });
  });

  it("needs a title on every experience entry and refuses more than 12", () => {
    expect(validateDraft(draft({ experience: [entry({ title: " " })] }))).toEqual({
      "experience.0.title": "Enter a title.",
    });
    expect(validateDraft(draft({ experience: [entry({ period: "p".repeat(41) })] }))["experience.0.period"]).toBe(
      "Use at most 40 characters.",
    );
    const thirteen = Array.from({ length: 13 }, (_, i) => entry({ key: `${i}` }));
    expect(validateDraft(draft({ experience: thirteen })).experience).toBe("Add at most 12 entries.");
  });

  it("sends the details without the row keys", () => {
    const body = toRequestBody(draft({ location: "Toronto", experience: [entry({ organization: "Acme" })] }));
    expect(body).toMatchObject({ location: "Toronto", linkedin_url: null, website_url: null });
    expect(body.experience).toEqual([
      { kind: "work", title: "Developer", organization: "Acme", period: "", description: "" },
    ]);
  });

  it("sends blank optional links as null and nothing that says verified", () => {
    const body = toRequestBody(draft({ github_username: " " }));
    expect(body).toMatchObject({ github_username: null, resume_url: null, projects: [{ demo_url: null }] });
    expect(JSON.stringify(body).toLowerCase()).not.toContain("verif");
  });
});
