import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { repoNameProblem, repositorySummary, type RepositoryPage } from "@/entities/repository";
import type { ApiResult, BrowserApi } from "@/shared/api/browser-client";

import { ProjectRepository } from "./project-repository";

vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => null }));

const base: RepositoryPage = {
  project_id: 5,
  viewer_role: "client",
  configured: true,
  installation: null,
  repository: null,
  project_state: "active",
  nda: { version: "draft-1", text: "To be defined", accepted: false, required: false },
  my_github_login: null,
  my_access: null,
  my_access_state: null,
  invitation_url: null,
  my_first_pull_request_url: null,
  latest_preview: null,
  needs_github_login: false,
  activity: [],
  actions: ["install_app"],
};

function fakeApi(pages: RepositoryPage[], responses: Record<string, ApiResult<unknown>> = {}): BrowserApi {
  let call = 0;
  const get = vi.fn(async (path: string) => {
    if (path === "/api/projects/5/repository/") return { ok: true, data: pages[Math.min(call++, pages.length - 1)] };
    return responses[path] ?? { ok: false, error: { code: "NOT_FOUND", message: "No." } };
  });
  const post = vi.fn(async (path: string) => responses[path] ?? { ok: true, data: pages[pages.length - 1] });
  return { get, post, put: post, patch: post, delete: post } as unknown as BrowserApi;
}

afterEach(() => vi.unstubAllGlobals());

describe("ProjectRepository", () => {
  it("sends the client to GitHub's install screen for their own account", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    const api = fakeApi([base], {
      "/api/projects/5/repository/install-url/": { ok: true, data: { url: "https://github.com/apps/x/installations/new?state=s" } },
    });
    render(<ProjectRepository projectId="5" api={api} />);
    expect(await screen.findByText("Not connected to GitHub yet.")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Install the NextNode app on GitHub" }));
    expect(assign).toHaveBeenCalledWith("https://github.com/apps/x/installations/new?state=s");
  });

  it("lets the Team Lead create the repository, checking the name first", async () => {
    const lead: RepositoryPage = {
      ...base,
      viewer_role: "lead",
      installation: { account_login: "acme-org", account_type: "Organization", active: true },
      actions: ["create_repository"],
    };
    const api = fakeApi([lead]);
    render(<ProjectRepository projectId="5" api={api} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Create repository" }));
    expect(screen.getByText(/Give the repository a name/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/Repository name/), "booking app");
    await user.click(screen.getByRole("button", { name: "Create repository" }));
    expect(api.post).toHaveBeenCalledWith("/api/projects/5/repository/", { name: "booking app", private: true });
  });

  it("asks a developer to accept the NDA before access, then shows what GitHub reported", async () => {
    const member: RepositoryPage = {
      ...base,
      viewer_role: "member",
      installation: { account_login: "acme-org", account_type: "Organization", active: true },
      repository: {
        full_name: "acme-org/booking", html_url: "https://github.com/acme-org/booking", default_branch: "main",
        created_by_nextnode: true, connected: true, transfer_to: null, repo_admin: { account_id: 1, display_name: "Ada" },
      },
      nda: { version: "draft-1", text: "To be defined", accepted: false, required: true },
      my_github_login: "bo-gh",
      activity: [{ kind: "ci", title: "Tests failing on main", url: "https://github.com/x", status: "failure", at: "2026-11-29T10:00:00Z" }],
      actions: ["accept_nda"],
    };
    const accepted: RepositoryPage = {
      ...member,
      nda: { ...member.nda, accepted: true },
      my_access: "push",
      my_access_state: "invited",
      invitation_url: "https://github.com/acme-org/booking/invitations",
      actions: ["join_repository"],
    };
    const api = fakeApi([member, accepted]);
    render(<ProjectRepository projectId="5" api={api} />);
    expect(await screen.findByText(/Repository admin: Ada/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tests failing on main" })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "I accept the NDA" }));
    expect(api.post).toHaveBeenCalledWith("/api/projects/5/repository/nda/");
    expect(await screen.findByText(/GitHub sent @bo-gh an invitation \(Write\)/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Accept the invitation on GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/acme-org/booking/invitations",
    );
    expect(screen.getByRole("button", { name: "Didn't get it? Send it again" })).toBeInTheDocument();
  });

  it("lets a developer who missed the invitation join, and shows a refused invitation as a request", async () => {
    const missed: RepositoryPage = {
      ...base,
      viewer_role: "member",
      installation: { account_login: "acme-org", account_type: "Organization", active: true },
      repository: {
        full_name: "acme-org/booking", html_url: "https://github.com/acme-org/booking", default_branch: "main",
        created_by_nextnode: true, connected: true, transfer_to: null, repo_admin: { account_id: 1, display_name: "Ada" },
      },
      nda: { version: "draft-1", text: "To be defined", accepted: true, required: true },
      my_github_login: "cy-gh",
      invitation_url: "https://github.com/acme-org/booking/invitations",
      actions: ["join_repository"],
    };
    const requested: RepositoryPage = { ...missed, my_access_state: "requested" };
    const api = fakeApi([missed, requested], {
      "/api/projects/5/repository/join/": { ok: true, data: { result: "requested", page: requested } },
    });
    render(<ProjectRepository projectId="5" api={api} />);
    expect(await screen.findByText("You're not in the repository yet.")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Join the repository" }));
    expect(api.post).toHaveBeenCalledWith("/api/projects/5/repository/join/");
    expect(await screen.findByText(/have been asked to add you/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try joining again" })).toBeInTheDocument();
  });

  it("says so plainly when the integration is off or the API fails", async () => {
    render(<ProjectRepository projectId="5" api={fakeApi([{ ...base, configured: false, actions: [] }])} />);
    expect(await screen.findByText("The GitHub connection isn't set up on this server yet.")).toBeInTheDocument();
  });
});

describe("repository helpers", () => {
  it("checks repository names the way GitHub does", () => {
    expect(repoNameProblem("booking app")).toBeNull();
    expect(repoNameProblem("")).toMatch(/Give the repository a name/);
    expect(repoNameProblem("bad/name")).toMatch(/letters, numbers/);
  });

  it("summarises where the code lives in plain words", () => {
    expect(repositorySummary(base)).toBe("Not connected to GitHub yet.");
    const linked = { ...base, installation: { account_login: "acme", account_type: "Organization" as const, active: true } };
    expect(repositorySummary(linked)).toBe("Connected to acme. No repository yet.");
  });
});
