import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AccountMenu } from "./account-menu";

const auth = vi.hoisted(() => ({ userId: "user_a" as string | null, closeUserProfile: vi.fn() }));

vi.mock("@clerk/nextjs", () => {
  function UserProfilePage({ children }: { children: ReactNode }) {
    return <div>{children}</div>;
  }
  function UserButton({ children }: { children: ReactNode }) {
    return <div>{children}</div>;
  }
  UserButton.UserProfilePage = UserProfilePage;
  return {
    UserButton,
    useAuth: () => ({ userId: auth.userId }),
    useClerk: () => ({ closeUserProfile: auth.closeUserProfile }),
  };
});
vi.mock("@/shared/lib/use-hydrated", () => ({ useHydrated: () => true }));
vi.mock("@/features/manage-account", async (original) => ({
  ...(await original<typeof import("@/features/manage-account")>()),
  AccountActionDialogs: ({ action }: { action: string | null }) => (action ? <p>flow: {action}</p> : null),
}));

beforeEach(() => {
  auth.userId = "user_a";
});

describe("AccountMenu (NN-48)", () => {
  it("closes Clerk's window and opens the chosen flow", async () => {
    render(<AccountMenu />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Deactivate" }));
    expect(auth.closeUserProfile).toHaveBeenCalled();
    expect(screen.getByText("flow: deactivate")).toBeInTheDocument();
  });

  it("never shows a flow to anyone but the person who opened it", async () => {
    const { rerender } = render(<AccountMenu />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Delete account" }));
    expect(screen.getByText("flow: delete")).toBeInTheDocument();

    auth.userId = null; // signed out: Next.js may keep this page's state for later
    rerender(<AccountMenu />);
    expect(screen.queryByText(/flow:/)).not.toBeInTheDocument();
    auth.userId = "user_a"; // the same person signs in again: the old flow stays gone
    rerender(<AccountMenu />);
    expect(screen.queryByText(/flow:/)).not.toBeInTheDocument();
  });
});
