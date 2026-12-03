/** Whether this browser has shown the guide to this client (NN-50). Read only in effects. */
const key = (accountId: number) => `nextnode:client-guide-seen:${accountId}`;

export function hasSeenGuide(accountId: number): boolean {
  try {
    return window.localStorage.getItem(key(accountId)) === "1";
  } catch {
    return true; // storage blocked: never pop the guide up uninvited
  }
}

export function markGuideSeen(accountId: number): void {
  try {
    window.localStorage.setItem(key(accountId), "1");
  } catch {
    // storage blocked: nothing to remember it in
  }
}
