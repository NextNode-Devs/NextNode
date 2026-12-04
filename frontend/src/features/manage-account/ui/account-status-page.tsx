import { TrashIcon, UserXIcon } from "lucide-react";

import type { AccountAction } from "../model/account-lifecycle";
import { DeactivateButton, DeleteButton } from "./account-buttons";

type Props = {
  /** Closes Clerk's window and opens the first confirmation pop-up. */
  onChoose: (action: AccountAction) => void;
};

/**
 * The "Account status" tab in Clerk's Manage account window (NN-48, #191):
 * Deactivate, then Delete, at the bottom. Clerk's own Delete section in
 * Security is hidden, so deleting always goes through NextNode.
 */
export function AccountStatusPage({ onChoose }: Props) {
  return (
    <div className="flex min-h-full flex-col gap-6 text-sm">
      <header className="space-y-1 border-b pb-4">
        <h2 className="text-base font-semibold">Account status</h2>
        <p className="text-muted-foreground">Take a break from NextNode, or leave it for good.</p>
      </header>
      <div className="mt-auto space-y-6">
        <section aria-labelledby="deactivate-account-title" className="space-y-2 border-b pb-6">
          <h3 id="deactivate-account-title" className="font-medium">
            Deactivate account
          </h3>
          <p className="text-muted-foreground">
            Sign out and hide your profile and projects until you sign in again and activate your account. Nothing is
            deleted.
          </p>
          <DeactivateButton onClick={() => onChoose("deactivate")}>
            <UserXIcon aria-hidden /> Deactivate
          </DeactivateButton>
        </section>
        <section aria-labelledby="delete-account-title" className="space-y-2">
          <h3 id="delete-account-title" className="font-medium">
            Delete account
          </h3>
          <p className="text-muted-foreground">
            Permanently delete your profile and your sign-in. This can&apos;t be undone.
          </p>
          <DeleteButton onClick={() => onChoose("delete")}>
            <TrashIcon aria-hidden /> Delete account
          </DeleteButton>
        </section>
      </div>
    </div>
  );
}
