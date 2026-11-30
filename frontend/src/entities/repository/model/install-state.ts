/**
 * GitHub returns the signed install ``state`` to the Setup URL, except when it
 * doesn't: after a sudo-mode (two-step) check, or when the app is already
 * installed and GitHub shows its settings page instead. We keep this tab's
 * state so the setup page can still finish. It is the same signed value the
 * server checks (project, account and age), so nothing extra is trusted.
 */
const KEY = "nextnode.github-install-state";

/** Keep the ``state`` from the install URL we are about to open. */
export function rememberInstallState(installUrl: string): void {
  try {
    const state = new URL(installUrl).searchParams.get("state");
    if (state) window.sessionStorage.setItem(KEY, state);
  } catch {
    // Storage blocked or an odd URL: GitHub's own redirect still carries the state.
  }
}

/** The state this tab kept, if any. */
export function recallInstallState(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function forgetInstallState(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing kept.
  }
}
