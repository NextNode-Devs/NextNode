import type { RepositoryPage } from "./repository";

/**
 * A team developer's first day on a project, step by step. Each step ticks
 * itself from what NextNode and GitHub already know: no self-reporting.
 */
export type GettingStartedStep = {
  id: "github" | "nda" | "join" | "first_pr";
  title: string;
  done: boolean;
  hint: string;
  /** Where to go for this step, when it's a link. */
  href?: string;
  linkLabel?: string;
};

export const CREATE_PR_HELP =
  "https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request";

const TEAM_ROLES = new Set<RepositoryPage["viewer_role"]>(["lead", "member", "job_developer"]);

/** The browser editor GitHub offers for any repository (github.dev): no installs needed. */
export function browserEditorUrl(fullName: string): string {
  return `https://github.dev/${fullName}`;
}

/** The checklist for this viewer, or ``null`` when it doesn't apply (clients, no repository yet). */
export function gettingStarted(page: RepositoryPage): GettingStartedStep[] | null {
  const repo = page.repository;
  if (!TEAM_ROLES.has(page.viewer_role) || !repo || !repo.connected) return null;
  const joined = page.my_access_state === "joined";
  const firstPr = page.my_first_pull_request_url;
  return [
    {
      id: "github",
      title: "Add your GitHub username",
      done: Boolean(page.my_github_login),
      hint: page.my_github_login
        ? `Using @${page.my_github_login} on GitHub.`
        : "NextNode invites this account to the repository.",
      href: page.my_github_login ? undefined : "/developers/me/edit",
      linkLabel: "Edit your portfolio",
    },
    {
      id: "nda",
      title: "Accept the NDA",
      done: page.nda.accepted,
      hint: page.nda.accepted ? "Accepted." : "You'll find it below. Access starts after you accept it.",
    },
    {
      id: "join",
      title: "Join the repository on GitHub",
      done: joined,
      hint: joined
        ? `You're in ${repo.full_name}.`
        : page.my_access_state === "invited"
          ? "GitHub sent you an invitation. Accept it to start."
          : "Once you've accepted the NDA, GitHub emails you an invitation.",
      href: !joined && page.my_access_state === "invited" ? (page.invitation_url ?? undefined) : undefined,
      linkLabel: "Accept the invitation",
    },
    {
      id: "first_pr",
      title: "Open your first pull request",
      done: Boolean(firstPr),
      hint: firstPr
        ? "Done. Your Team Lead reviews it before it's merged."
        : "Make a small change on a new branch, then open a pull request. You can edit in your browser, with nothing to install.",
      href: firstPr ?? (joined ? browserEditorUrl(repo.full_name) : undefined),
      linkLabel: firstPr ? "See your pull request" : "Open the code in your browser",
    },
  ];
}
