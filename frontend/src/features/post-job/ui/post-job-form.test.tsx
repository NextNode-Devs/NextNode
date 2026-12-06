import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PostJobForm } from "./post-job-form";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const toast = vi.fn();
vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => api }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/shared/lib/toast", () => ({ toast: (input: unknown) => toast(input) }));
vi.mock("@/shared/lib/use-hydrated", () => ({ useHydrated: () => true }));
vi.mock("@/shared/lib/format-date", async (original) => ({
  ...(await original<typeof import("@/shared/lib/format-date")>()),
  todayIso: () => "2026-12-07",
}));

async function fill(user: ReturnType<typeof userEvent.setup>, dates: { start: string; due: string }) {
  await user.type(screen.getByLabelText(/^Title/), "Fix the checkout bug");
  await user.type(screen.getByLabelText(/^Description/), "The pay button fails on Safari.");
  await user.type(screen.getByLabelText(/^Skills required/), "Django{Enter}");
  fireEvent.change(screen.getByLabelText(/^Start date/), { target: { value: dates.start } });
  fireEvent.change(screen.getByLabelText(/^Due date/), { target: { value: dates.due } });
}

describe("PostJobForm", () => {
  beforeEach(() => {
    api.get.mockResolvedValue({ ok: true, data: [] }); // skill suggestions
    api.post.mockReset();
    router.push.mockReset();
    toast.mockClear();
  });

  it("refuses a past start and a due date over a month away before sending anything", async () => {
    const user = userEvent.setup();
    render(<PostJobForm />);
    await fill(user, { start: "2026-12-06", due: "2027-01-20" });
    await user.click(screen.getByRole("button", { name: "Post job" }));
    expect(api.post).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Your job wasn't posted.");
    expect(screen.getByLabelText(/^Start date/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("The start date can't be in the past.")).toBeInTheDocument();
    expect(screen.getByText(/latest due date is 2027-01-06/)).toBeInTheDocument();
  });

  it("limits the date pickers to today and one month after the start", async () => {
    render(<PostJobForm />);
    expect(screen.getByLabelText(/^Start date/)).toHaveAttribute("min", "2026-12-07");
    fireEvent.change(screen.getByLabelText(/^Start date/), { target: { value: "2027-01-31" } });
    expect(screen.getByLabelText(/^Due date/)).toHaveAttribute("max", "2027-02-28");
  });

  it("posts the job, confirms it and opens it", async () => {
    const user = userEvent.setup();
    api.post.mockResolvedValue({ ok: true, data: { id: 42 } });
    render(<PostJobForm />);
    await fill(user, { start: "2026-12-07", due: "2026-12-20" });
    await user.click(screen.getByRole("button", { name: "Post job" }));
    expect(api.post).toHaveBeenCalledWith("/api/jobs/", {
      title: "Fix the checkout bug",
      description: "The pay button fails on Safari.",
      skills: ["Django"],
      start_date: "2026-12-07",
      due_date: "2026-12-20",
    });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Job posted", tone: "success" }));
    expect(router.push).toHaveBeenCalledWith("/jobs/42");
  });

  it("shows the API's own message on the field it names", async () => {
    const user = userEvent.setup();
    api.post.mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Some fields need attention.", fields: { due_date: ["Pick another day."] } },
    });
    render(<PostJobForm />);
    await fill(user, { start: "2026-12-07", due: "2026-12-20" });
    await user.click(screen.getByRole("button", { name: "Post job" }));
    expect(await screen.findByText("Pick another day.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Due date/)).toHaveAttribute("aria-invalid", "true");
    expect(router.push).not.toHaveBeenCalled();
  });
});
