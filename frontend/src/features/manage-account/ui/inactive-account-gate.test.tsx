import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { BrowserApi } from "@/shared/api/browser-client";

import { InactiveAccountGate } from "./inactive-account-gate";

vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ isSignedIn: true }), useClerk: () => ({ signOut: vi.fn() }) }));
vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => null }));

function fakeApi(status: "active" | "inactive" | "deleted") {
  return {
    get: vi.fn(async () => ({ ok: true, data: { clerk_user_id: "user_1", account: { id: 7, status } } })),
    post: vi.fn(async () => ({ ok: true, data: { status: "active" } })),
  } as unknown as BrowserApi;
}

describe("InactiveAccountGate", () => {
  it("asks a deactivated person to activate; yes activates and carries on", async () => {
    const user = userEvent.setup();
    const api = fakeApi("inactive");
    const reload = vi.fn();
    render(<InactiveAccountGate api={api} signOut={vi.fn()} signedIn reload={reload} />);
    const dialog = await screen.findByRole("dialog", { name: "Your account is deactivated" });
    expect(dialog).toHaveTextContent("Do you want to activate your account?");
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument(); // must answer

    await user.click(screen.getByRole("button", { name: "Yes, activate" }));
    expect(api.post).toHaveBeenCalledWith("/api/me/account/activate/");
    // A full reload, so lists and the live connection that failed while deactivated load again.
    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(window.sessionStorage.getItem("nextnode:account-activated")).toBe("1");
  });

  it("welcomes the person back after that reload", async () => {
    window.sessionStorage.setItem("nextnode:account-activated", "1");
    render(<InactiveAccountGate api={fakeApi("active")} signOut={vi.fn()} signedIn />);
    await waitFor(() => expect(window.sessionStorage.getItem("nextnode:account-activated")).toBeNull());
  });

  it("no signs them out to sign-in again", async () => {
    const user = userEvent.setup();
    const signOut = vi.fn(async () => undefined);
    render(<InactiveAccountGate api={fakeApi("inactive")} signOut={signOut} signedIn />);
    await user.click(await screen.findByRole("button", { name: "No, sign out" }));
    expect(signOut).toHaveBeenCalledWith({ redirectUrl: "/sign-in" });
  });

  it("stays out of the way for active accounts and signed-out visitors", async () => {
    const api = fakeApi("active");
    const { unmount } = render(<InactiveAccountGate api={api} signOut={vi.fn()} signedIn />);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/api/me/"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    unmount();

    const signedOut = fakeApi("inactive");
    render(<InactiveAccountGate api={signedOut} signOut={vi.fn()} signedIn={false} />);
    expect(signedOut.get).not.toHaveBeenCalled();
  });

  it("sends a deleted account whose sign-in survived to sign-up", async () => {
    const user = userEvent.setup();
    const signOut = vi.fn(async () => undefined);
    render(<InactiveAccountGate api={fakeApi("deleted")} signOut={signOut} signedIn />);
    await screen.findByRole("dialog", { name: "This account was deleted" });
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledWith({ redirectUrl: "/sign-up" });
  });
});
