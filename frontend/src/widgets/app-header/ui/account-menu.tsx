"use client";

import { UserButton, useAuth, useClerk } from "@clerk/nextjs";
import { UserCogIcon } from "lucide-react";
import { useState } from "react";

import { AccountActionDialogs, AccountStatusPage, type AccountAction } from "@/features/manage-account";
import { useHydrated } from "@/shared/lib/use-hydrated";

const placeholder = <span className="size-7 rounded-full bg-muted" aria-hidden />;

/** Clerk's own "Delete account" (Security tab) is hidden: deleting goes through NextNode (NN-48). */
const APPEARANCE = { elements: { profileSection__danger: { display: "none" } } };

/**
 * Clerk's account menu, mounted only after hydration. The server renders it
 * empty (Clerk hasn't loaded there), but in the browser Clerk's script can
 * finish loading before React hydrates a busy page, so rendering it straight
 * away made the first browser render differ from the server's HTML (React
 * error #418, seen in the e2e suite under load).
 *
 * NN-48 (#191): Manage account gets an "Account status" tab with Deactivate and
 * Delete. Choosing one closes Clerk's window and opens NextNode's two
 * confirmation pop-ups over the page. The open flow belongs to the user who
 * opened it: Next.js keeps this component's state across navigations, so after
 * signing out and in again (or as someone else) it must not reappear.
 */
export function AccountMenu() {
  const hydrated = useHydrated();
  const clerk = useClerk();
  const { userId } = useAuth();
  const [open, setOpen] = useState<{ action: AccountAction; userId: string } | null>(null);
  // Signed out, or someone else signed in: drop the flow for good, so signing back in can't revive it.
  if (open && open.userId !== userId) setOpen(null);
  if (!hydrated) return placeholder;

  const action = open && open.userId === userId ? open.action : null;
  const choose = (next: AccountAction) => {
    clerk.closeUserProfile();
    if (userId) setOpen({ action: next, userId });
  };

  return (
    <>
      <UserButton appearance={APPEARANCE}>
        <UserButton.UserProfilePage
          label="Account status"
          url="account-status"
          labelIcon={<UserCogIcon className="size-4" aria-hidden />}
        >
          <AccountStatusPage onChoose={choose} />
        </UserButton.UserProfilePage>
      </UserButton>
      <AccountActionDialogs action={action} onClose={() => setOpen(null)} />
    </>
  );
}
