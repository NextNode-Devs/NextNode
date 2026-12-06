import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Job, JobViewer } from "@/entities/job";

import { JobDetail } from "./job-detail";

vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => ({}) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const NOBODY: JobViewer = { is_owner: false, is_taker: false, can_take: false, can_submit: false, can_approve: false };
const BASE: Job = {
  id: 7,
  title: "Fix the checkout bug",
  description: "The pay button fails on Safari.",
  skills: [{ key: "django", label: "Django" }],
  start_date: "2026-12-07",
  due_date: "2026-12-20",
  status: "open",
  client: { account_id: 1, display_name: "Grace" },
  taken_by: null,
  created_at: "2026-12-07T15:00:00Z",
  taken_at: null,
  submitted_at: null,
  approved_at: null,
  submission: null,
  viewer: NOBODY,
};
const SUBMITTED: Job = {
  ...BASE,
  status: "submitted",
  taken_by: { account_id: 2, display_name: "Ada" },
  submission: { filename: "code.zip", size_bytes: 2048, note: "Run npm start.", submitted_at: "2026-12-10T15:00:00Z" },
};

const show = (job: Job, forClient = false) => render(<JobDetail job={job} forClient={forClient} />);

describe("JobDetail", () => {
  it("shows the job, its timeline and skills, and that paying is planned", () => {
    show({ ...BASE, viewer: { ...NOBODY, can_take: true } });
    expect(screen.getByRole("heading", { level: 1, name: "Fix the checkout bug" })).toBeInTheDocument();
    expect(screen.getByText(/Dec 7, 2026 – Dec 20, 2026/)).toBeInTheDocument();
    expect(screen.getByText("Django")).toBeInTheDocument();
    expect(screen.getByText("Planned")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Take this job" })).toBeInTheDocument();
  });

  it("offers the developer who took it the submit form, and nothing else", () => {
    show({ ...BASE, status: "taken", taken_by: { account_id: 2, display_name: "Ada" }, viewer: { ...NOBODY, is_taker: true, can_submit: true } });
    expect(screen.getByRole("button", { name: "Submit work" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Take this job" })).not.toBeInTheDocument();
  });

  it("shows the client the code files in client wording, with download and approve", () => {
    show({ ...SUBMITTED, viewer: { ...NOBODY, is_owner: true, can_approve: true } }, true);
    expect(screen.getByText("Waiting for your check")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Code files" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download code.zip" })).toBeInTheDocument();
    expect(screen.getByText("Run npm start.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve the work" })).toBeInTheDocument();
  });

  it("never offers approval to the developer", () => {
    show({ ...SUBMITTED, viewer: { ...NOBODY, is_taker: true } });
    expect(screen.getByText("Submitted")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve the work" })).not.toBeInTheDocument();
    expect(screen.getByText("Waiting for the client to approve it.")).toBeInTheDocument();
  });

  it("tells the client an expired job is gone from developers' lists, with a way forward", () => {
    show({ ...BASE, status: "expired", viewer: { ...NOBODY, is_owner: true } }, true);
    expect(screen.getByText("Expired")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "This job expired" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Post a new job" })).toHaveAttribute("href", "/jobs/new");
  });
});
