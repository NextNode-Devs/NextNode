import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { FeatureBoard, FeatureChange } from "@/entities/feature-change";
import type { ApiResult, BrowserApi } from "@/shared/api/browser-client";

import { FeatureChangesBoard } from "./feature-changes-board";

vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => null }));

const CHANGE: FeatureChange = {
  id: 7,
  project_id: 5,
  kind: "add",
  text: "Add a waiting list for full classes.",
  status: "proposed",
  proposed_by_name: "Grace",
  created_at: "2026-12-04T15:00:00Z",
  decided_by_name: null,
  decided_at: null,
  decline_reason: null,
  revised_offer: null,
  is_new: true,
};

const board = (overrides: Partial<FeatureBoard> = {}): FeatureBoard => ({
  project_id: 5,
  viewer_role: "lead",
  takes_changes: true,
  closed_message: null,
  can_propose: false,
  can_decide: true,
  new_count: 1,
  changes: [CHANGE],
  ...overrides,
});

const NO: ApiResult<unknown> = { ok: false, error: { code: "NOT_FOUND", message: "We couldn't find that project." } };

function fakeApi(get: ApiResult<unknown>, posts: Record<string, ApiResult<unknown>> = {}): BrowserApi {
  return {
    get: vi.fn(async () => get),
    post: vi.fn(async (path: string) => posts[path] ?? NO),
  } as unknown as BrowserApi;
}

describe("FeatureChangesBoard", () => {
  it("shows a change as New until the Team Lead opens it, then lets them accept it", async () => {
    const accepted = { ...CHANGE, status: "accepted", decided_by_name: "Ada", decided_at: "2026-12-05T15:00:00Z", revised_offer: "planned", is_new: false };
    const api = fakeApi(
      { ok: true, data: board() },
      {
        "/api/feature-changes/7/open/": { ok: true, data: { ...CHANGE, is_new: false } },
        "/api/feature-changes/7/accept/": { ok: true, data: accepted },
      },
    );
    const user = userEvent.setup();
    render(<FeatureChangesBoard projectId={5} api={api} />);
    expect(await screen.findByText("New")).toBeInTheDocument();
    expect(screen.getByText("1 new")).toBeInTheDocument();
    expect(screen.getByText("Needs the Team Lead's answer")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Open/ }));
    expect(api.post).toHaveBeenCalledWith("/api/feature-changes/7/open/");
    expect(screen.queryByText("New")).not.toBeInTheDocument();
    expect(screen.getByText("Nothing new")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Accept change" }));
    expect(await screen.findByText(/Ada accepted this/)).toBeInTheDocument();
    expect(screen.getByText("Planned")).toBeInTheDocument();
  });

  it("asks the Team Lead for a reason before declining", async () => {
    const declined = { ...CHANGE, status: "declined", decided_by_name: "Ada", decided_at: "2026-12-05T15:00:00Z", decline_reason: "Out of budget.", is_new: false };
    const api = fakeApi({ ok: true, data: board() }, { "/api/feature-changes/7/decline/": { ok: true, data: declined } });
    const user = userEvent.setup();
    render(<FeatureChangesBoard projectId={5} api={api} />);
    await user.click(await screen.findByRole("button", { name: /^Open/ }));
    await user.click(screen.getByRole("button", { name: "Decline…" }));
    await user.click(screen.getByRole("button", { name: "Decline change" }));
    expect(screen.getByText("Say why you're declining.")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Why are you declining/), "Out of budget.");
    await user.click(screen.getByRole("button", { name: "Decline change" }));
    expect(await screen.findByText("Out of budget.")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith("/api/feature-changes/7/decline/", { reason: "Out of budget." });
  });

  it("lets the client ask for a change from the empty state, and shows it at the top", async () => {
    const created = { ...CHANGE, id: 8, kind: "remove", text: "Remove the gift cards page.", is_new: false };
    const api = fakeApi(
      { ok: true, data: board({ viewer_role: "client", can_propose: true, can_decide: false, new_count: 0, changes: [] }) },
      { "/api/projects/5/feature-changes/": { ok: true, data: created } },
    );
    const user = userEvent.setup();
    render(<FeatureChangesBoard projectId={5} api={api} />);
    expect(await screen.findByText("No feature changes yet")).toBeInTheDocument();
    await user.click(screen.getByLabelText("Remove a feature"));
    await user.click(screen.getByRole("button", { name: "Send to the Team Lead" }));
    expect(screen.getByText("Use 5 to 1000 characters.")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/What should be removed/), "Remove the gift cards page.");
    await user.click(screen.getByRole("button", { name: "Send to the Team Lead" }));
    const list = await screen.findByRole("list");
    expect(within(list).getByText("Remove the gift cards page.")).toBeInTheDocument();
    expect(within(list).getByText("Waiting for the Team Lead")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith("/api/projects/5/feature-changes/", { kind: "remove", text: "Remove the gift cards page." });
  });

  it("gives members no buttons and explains when the project takes no changes", async () => {
    const closed = "This project is no longer being built, so it can't take feature changes.";
    const api = fakeApi({
      ok: true,
      data: board({ viewer_role: "member", can_decide: false, takes_changes: false, closed_message: closed }),
    });
    const user = userEvent.setup();
    render(<FeatureChangesBoard projectId={5} api={api} />);
    expect(await screen.findByText(closed)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Open/ }));
    expect(screen.queryByRole("button", { name: "Accept change" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send to the Team Lead" })).not.toBeInTheDocument();
  });

  it("shows permission denied for outsiders and a retry when the API fails", async () => {
    const { unmount } = render(<FeatureChangesBoard projectId={5} api={fakeApi(NO)} />);
    expect(await screen.findByText("Only the client and team can see this")).toBeInTheDocument();
    unmount();
    const down = fakeApi({ ok: false, error: { code: "UNREACHABLE", message: "The API could not be reached." } });
    render(<FeatureChangesBoard projectId={5} api={down} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't load the feature changes");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
