/**
 * An account's status as the API reports it (A0, NN-48 #191). `inactive`: its
 * owner deactivated it and can activate it again by signing in. `deleted`: gone;
 * its kept records are named "NextNode User" by the API.
 */
export type AccountStatus = "active" | "inactive" | "deleted";

/** The label shown next to a name; active people get none. */
export const ACCOUNT_STATUS_LABEL: Record<AccountStatus, string | null> = {
  active: null,
  inactive: "Deactivated",
  deleted: null, // the name itself already reads "NextNode User"
};

export function isAway(status: AccountStatus | undefined): boolean {
  return status === "inactive" || status === "deleted";
}
