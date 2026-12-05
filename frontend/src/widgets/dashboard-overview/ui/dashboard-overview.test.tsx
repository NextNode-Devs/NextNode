import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ApiResult } from "@/shared/api/types";

import type { OverviewData, OverviewProject } from "../model/overview";
import { DashboardOverview } from "./dashboard-overview";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const project = (id: number, title: string, over: Partial<OverviewProject> = {}): OverviewProject => ({
  project: { id, kind: "client", status: "InProgress", title },
  role: "lead",
  has_access: true,
  needs_lead: false,
  progress: null,
  latest_update: null,
  ...over,
});

const PROGRESS = {
  milestones_done: 1,
  milestones_total: 4,
  next_milestone: { sequence: 2, title: "Booking flow", due_date: "2027-02-01", status: "under_review" as const },
  paid_cents: 200_000,
  total_cents: 1_000_000,
};

const DATA: OverviewData = {
  projects: [
    project(4, "Clinic booking app", {
      progress: PROGRESS,
      latest_update: {
        id: 7,
        project_id: 4,
        author: { account_id: 1, display_name: "Ada", role: "lead" },
        body: "The booking flow is on staging.",
        created_at: "2026-12-01T15:00:00Z",
        milestone_sequence: 2,
      },
    }),
    project(5, "Campus marketplace", { role: "assistant_lead" }),
    project(6, "Event ticketing", { role: "member", has_access: false }),
  ],
  attention: [
    {
      id: "applicants-4",
      kind: "applicants_waiting",
      project_id: 4,
      project_title: "Clinic booking app",
      role: "lead",
      text: "2 developers asked to join your team.",
      action_label: "Review applications",
      link: "/projects/4",
    },
    {
      id: "team-invite-9",
      kind: "invitation_waiting",
      project_id: 9,
      project_title: "Pet adoption portal",
      role: null,
      text: "Mary invited you to join this team.",
      action_label: "See the invitation",
      link: "/projects/9",
    },
  ],
  conversations: [],
};

const show = (result: ApiResult<OverviewData>, role: "developer" | "client" = "developer") =>
  render(<DashboardOverview accountRole={role} result={result} />);
const projectList = () => screen.getByRole("list", { name: "Your projects" });
const rowOf = (title: string) => within(projectList()).getByText(title).closest("li")!;

describe("DashboardOverview", () => {
  it("shows each project's role, latest update and a link to it, with no prototype label", () => {
    show({ ok: true, data: DATA });
    expect(within(projectList()).getAllByRole("listitem")).toHaveLength(3);
    const clinic = rowOf("Clinic booking app");
    expect(clinic).toHaveTextContent("Team Lead");
    expect(clinic).toHaveTextContent("Latest update: The booking flow is on staging.");
    expect(within(clinic).getByRole("link", { name: "Open project: Clinic booking app" })).toHaveAttribute("href", "/projects/4");
    expect(rowOf("Campus marketplace")).toHaveTextContent("Assistant Lead");
    expect(rowOf("Campus marketplace")).toHaveTextContent("No updates yet.");
    expect(screen.queryByText("Prototype")).not.toBeInTheDocument();
  });

  it("shows progress only on a project with a milestone plan", () => {
    show({ ok: true, data: DATA });
    const bar = screen.getByRole("progressbar", { name: "Progress on Clinic booking app" });
    expect(bar).toHaveAttribute("aria-valuenow", "25");
    expect(bar).toHaveAttribute("aria-valuetext", "1 of 4 milestones done");
    const clinic = rowOf("Clinic booking app");
    expect(clinic).toHaveTextContent("Next: Booking flow (milestone 2), due Feb 1, 2027. Under review.");
    expect(clinic).toHaveTextContent("Paid: CAD 2,000.00 of CAD 10,000.00 total");
    expect(within(rowOf("Campus marketplace")).queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("What to do next")).not.toBeInTheDocument(); // clients only
  });

  it("tells a client what waits on them in plain words, and when everything is approved", () => {
    const client = (progress: OverviewProject["progress"]) => ({
      ok: true as const,
      data: { ...DATA, projects: [project(4, "Clinic booking app", { role: "client", progress })] },
    });
    const { unmount } = show(client({ ...PROGRESS, paid_cents: 0 }), "client");
    expect(rowOf("Clinic booking app")).toHaveTextContent("Waiting for your check.");
    expect(rowOf("Clinic booking app")).toHaveTextContent("Paid: CAD 0.00 of CAD 10,000.00 total");
    expect(screen.queryByRole("group", { name: "Show projects where I'm" })).not.toBeInTheDocument();
    unmount();
    show(client({ ...PROGRESS, milestones_done: 4, next_milestone: null }), "client");
    expect(rowOf("Clinic booking app")).toHaveTextContent("Every milestone is approved.");
  });

  it("gives a client one next step per project, linked when it's their turn", () => {
    const review: OverviewData["attention"][number] = {
      id: "milestone-2",
      kind: "review_milestone",
      project_id: 4,
      project_title: "Clinic booking app",
      role: "client",
      text: "Milestone 2, Booking flow, is ready for your check.",
      action_label: "Check the milestone",
      link: "/projects/4/milestones",
    };
    const projects = [
      project(4, "Clinic booking app", { role: "client", progress: PROGRESS }),
      project(5, "Campus marketplace", { role: "client", progress: PROGRESS, project: { id: 5, kind: "client", status: "Closed", title: "Campus marketplace" } }),
    ];
    show({ ok: true, data: { ...DATA, projects, attention: [review] } }, "client");
    const clinic = rowOf("Clinic booking app");
    expect(clinic).toHaveTextContent("What to do nextCheck the finished milestone.");
    expect(within(clinic).getByRole("link", { name: "Check the milestone: Clinic booking app" })).toHaveAttribute("href", "/projects/4/milestones");
    const cancelled = rowOf("Campus marketplace");
    expect(cancelled).toHaveTextContent("This project was cancelled, so nothing more is due.");
    expect(cancelled).not.toHaveTextContent("Next: Booking flow");
    expect(within(cancelled).getAllByRole("link")).toHaveLength(1); // only "Open project"
  });

  it("shows a project the viewer left, with no way in", () => {
    show({ ok: true, data: DATA });
    const row = rowOf("Event ticketing");
    expect(row).toHaveTextContent("You're no longer on this team");
    expect(within(row).queryByRole("link")).not.toBeInTheDocument();
    expect(row).not.toHaveTextContent("No updates yet");
  });

  it("links each attention item to where it's dealt with", () => {
    show({ ok: true, data: DATA });
    const attention = screen.getByRole("list", { name: "Needs attention" });
    expect(within(attention).getByRole("link", { name: "Review applications: Clinic booking app" })).toHaveAttribute("href", "/projects/4");
    expect(within(attention).getByRole("link", { name: "See the invitation: Pet adoption portal" })).toHaveAttribute("href", "/projects/9");
  });

  it("filters projects and needs attention by role, with the keyboard", async () => {
    const user = userEvent.setup();
    show({ ok: true, data: DATA });
    await user.click(screen.getByRole("radio", { name: "All roles, 3 projects" }));
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Team Lead, 1 project" })).toBeChecked();
    expect(within(projectList()).getAllByRole("listitem")).toHaveLength(1);
    expect(within(screen.getByRole("list", { name: "Needs attention" })).getAllByRole("listitem")).toHaveLength(1);
    await user.keyboard("{ArrowRight}");
    expect(screen.getByText("Nothing needs your attention right now.")).toBeInTheDocument();
  });

  it("says so when there is nothing yet", () => {
    show({ ok: true, data: { projects: [], attention: [], conversations: [] } });
    expect(screen.getByText(/No projects yet/)).toBeInTheDocument();
    expect(screen.getByText("Nothing needs your attention right now.")).toBeInTheDocument();
    expect(screen.getByText(/No team chats yet/)).toBeInTheDocument();
  });

  it("shows the error state with a way to try again", () => {
    show({ ok: false, error: { code: "UNREACHABLE", message: "The API could not be reached." } });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load your overview");
    expect(alert).toHaveTextContent("The API could not be reached.");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("shows permission denied with the server's reason and a way on", () => {
    show({ ok: false, error: { code: "FORBIDDEN", message: "Finish setting up your account first." } });
    expect(screen.getByRole("heading", { name: "You can't see this overview" })).toBeInTheDocument();
    expect(screen.getByText("Finish setting up your account first.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse projects" })).toHaveAttribute("href", "/projects");
    expect(screen.queryByRole("list", { name: "Your projects" })).not.toBeInTheDocument();
  });
});
