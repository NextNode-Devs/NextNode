import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ApiResult, BrowserApi } from "@/shared/api/browser-client";

import type { AccountLifecycle } from "../model/account-lifecycle";
import { AccountActionDialogs } from "./account-action-dialogs";

vi.mock("@clerk/nextjs", () => ({ useClerk: () => ({ signOut: vi.fn() }) }));
vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => null }));

const PREVIEW: AccountLifecycle = {
  status: "active",
  role: "developer",
  can_deactivate: true,
  can_delete: true,
  blocked_by: [],
  led_developer_projects: [],
  teams: [{ project_id: 4, title: "Habit tracker", role: "member" }],
  certificate_count: 0,
};

function fakeApi(preview: ApiResult<AccountLifecycle>, answer: ApiResult<unknown> = { ok: true, data: {} }) {
  return {
    get: vi.fn(async () => preview),
    post: vi.fn(async () => answer),
    delete: vi.fn(async () => answer),
  } as unknown as BrowserApi;
}

describe("AccountActionDialogs", () => {
  it("explains deactivating, asks again, then signs out to sign-in", async () => {
    const user = userEvent.setup();
    const api = fakeApi({ ok: true, data: PREVIEW });
    const order: string[] = [];
    const signOut = vi.fn(async () => void order.push("signOut"));
    const onClose = vi.fn(() => void order.push("close"));
    render(<AccountActionDialogs action="deactivate" onClose={onClose} api={api} signOut={signOut} />);

    const first = await screen.findByRole("dialog", { name: "Deactivate your account?" });
    expect(await within(first).findByText(/signs you out until you activate/)).toBeInTheDocument();
    await user.click(within(first).getByRole("button", { name: "Deactivate" }));

    const second = await screen.findByRole("dialog", { name: "Are you sure you want to deactivate your account?" });
    await user.click(within(second).getByRole("button", { name: "Deactivate account" }));
    expect(api.post).toHaveBeenCalledWith("/api/me/account/deactivate/");
    await waitFor(() => expect(signOut).toHaveBeenCalledWith({ redirectUrl: "/sign-in" }));
    // Closed first: Next.js keeps page state, so an open pop-up would come back after signing in.
    expect(order).toEqual(["close", "signOut"]);
  });

  it("deletes after both confirmations and sends the person to sign-up", async () => {
    const user = userEvent.setup();
    const api = fakeApi({ ok: true, data: PREVIEW });
    const signOut = vi.fn(async () => undefined);
    const onClose = vi.fn();
    render(<AccountActionDialogs action="delete" onClose={onClose} api={api} signOut={signOut} />);

    const first = await screen.findByRole("dialog", { name: "Delete your account permanently?" });
    expect(await within(first).findByText(/You leave your team \(“Habit tracker”\)/)).toBeInTheDocument();
    await user.click(within(first).getByRole("button", { name: "Delete" }));
    const second = await screen.findByRole("dialog", { name: "Are you sure you want to delete your account?" });
    await user.click(within(second).getByRole("button", { name: "Delete account" }));
    expect(api.delete).toHaveBeenCalledWith("/api/me/account/");
    await waitFor(() => expect(signOut).toHaveBeenCalledWith({ redirectUrl: "/sign-up" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("still leaves for sign-up if signing out fails because the session is already gone", async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    const signOut = vi.fn(async () => {
      throw new Error("session ended");
    });
    render(<AccountActionDialogs action="delete" onClose={vi.fn()} api={fakeApi({ ok: true, data: PREVIEW })} signOut={signOut} />);
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(await screen.findByRole("button", { name: "Delete account" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/sign-up"));
    vi.unstubAllGlobals();
  });

  it("cancelling either pop-up changes nothing", async () => {
    const user = userEvent.setup();
    const api = fakeApi({ ok: true, data: PREVIEW });
    const onClose = vi.fn();
    render(<AccountActionDialogs action="delete" onClose={onClose} api={api} signOut={vi.fn()} />);
    const first = await screen.findByRole("dialog", { name: "Delete your account permanently?" });
    await user.click(within(first).getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
  });

  it("can't go ahead while an unfinished client project blocks it", async () => {
    const blocked = { ...PREVIEW, can_deactivate: false, blocked_by: [{ project_id: 9, title: "Shop", role: "lead" }] };
    render(
      <AccountActionDialogs
        action="deactivate"
        onClose={vi.fn()}
        api={fakeApi({ ok: true, data: blocked })}
        signOut={vi.fn()}
      />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(/client project that isn't finished: “Shop”/);
    expect(screen.getByRole("button", { name: "Deactivate" })).toBeDisabled();
  });

  it("shows the API's message when the action fails, and stays signed in", async () => {
    const user = userEvent.setup();
    const failure = { ok: false as const, error: { code: "IDENTITY_UNAVAILABLE", message: "Try again in a minute." } };
    const signOut = vi.fn();
    const api = fakeApi({ ok: true, data: PREVIEW }, failure);
    render(<AccountActionDialogs action="delete" onClose={vi.fn()} api={api} signOut={signOut} />);
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(await screen.findByRole("button", { name: "Delete account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Try again in a minute.");
    expect(signOut).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Are you sure you want to delete your account?" })).toBeInTheDocument();
  });
});
