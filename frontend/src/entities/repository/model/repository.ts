/**
 * A project's GitHub repository through the NextNode GitHub App (#199).
 *
 * The repository lives in the client's own GitHub account: the client installs
 * the app there, and NextNode acts only on the repositories they allow. Access
 * is kept in step with the team on the server; the browser only shows it.
 * Shapes mirror `GET /api/projects/{id}/repository/`.
 */

export type RepoAccessState = "invited" | "joined" | "requested";

export type RepoViewerRole = "client" | "lead" | "member" | "job_developer";

export type RepoAction =
  | "install_app"
  | "create_repository"
  | "connect_repository"
  | "accept_nda"
  | "join_repository"
  | "sync_access"
  | "view_audit_log"
  | "set_repo_admin"
  | "transfer_repository";

export type RepoActivity = {
  kind: "ci" | "pr_merged" | "preview" | "push" | "access_changed_on_github" | "transferred";
  title: string;
  url: string;
  status: "success" | "failure" | "pending" | "info";
  at: string;
};

export type RepositoryPage = {
  project_id: number;
  viewer_role: RepoViewerRole;
  /** False when the NextNode GitHub App isn't set up on this server. */
  configured: boolean;
  installation: { account_login: string; account_type: "Organization" | "User"; active: boolean } | null;
  repository: {
    full_name: string;
    html_url: string;
    default_branch: string;
    created_by_nextnode: boolean;
    connected: boolean;
    transfer_to: string | null;
    repo_admin: { account_id: number; display_name: string } | null;
  } | null;
  project_state: "active" | "archived" | "closed";
  /** The wording is "To be defined" until it is researched; acceptance is still recorded. */
  nda: { version: string; text: string; accepted: boolean; required: boolean };
  my_github_login: string | null;
  my_access: "pull" | "push" | "maintain" | null;
  /** invited: GitHub emailed them; joined: GitHub confirmed; requested: GitHub refused, the admin was asked. */
  my_access_state: RepoAccessState | null;
  /** Where GitHub shows the viewer's pending invitation. */
  invitation_url: string | null;
  /** The first pull request the viewer opened on this project (getting-started checklist). */
  my_first_pull_request_url: string | null;
  /** The newest preview deployment GitHub reported, for the client and the team. */
  latest_preview: { url: string; title: string; at: string } | null;
  needs_github_login: boolean;
  activity: RepoActivity[];
  actions: RepoAction[];
};

export type AuditEntry = { actor_account_id: number | null; action: string; detail: string; at: string };

export const ACCESS_LABEL: Record<NonNullable<RepositoryPage["my_access"]>, string> = {
  pull: "Read only",
  push: "Write",
  maintain: "Maintain (repository admin)",
};

/** Plain words for the client (stakeholder Q3): "Code" rather than "repository" where it helps. */
export function repositorySummary(page: RepositoryPage): string {
  if (!page.configured) return "The GitHub connection isn't set up on this server yet.";
  if (!page.installation?.active) return "Not connected to GitHub yet.";
  if (!page.repository) return `Connected to ${page.installation.account_login}. No repository yet.`;
  if (!page.repository.connected) return "The repository is disconnected: the client removed the app or the repository.";
  const owner = page.repository.full_name.split("/")[0];
  return `Code lives in ${page.repository.full_name}, in ${owner}'s own GitHub account, not NextNode's.`;
}

/** A plain GitHub name: letters, numbers, dots, dashes or underscores (spaces become dashes on the server). */
export function repoNameProblem(name: string): string | null {
  const value = name.trim().split(/\s+/).join("-");
  if (!value) return "Give the repository a name, such as booking-app.";
  if (value.length > 100 || !/^[A-Za-z0-9._-]+$/.test(value)) {
    return "Use letters, numbers, dots, dashes or underscores, such as booking-app.";
  }
  return null;
}
