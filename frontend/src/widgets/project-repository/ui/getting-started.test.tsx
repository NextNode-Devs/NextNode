import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { RepositoryPage } from "@/entities/repository";
import type { BrowserApi } from "@/shared/api/browser-client";

import { ProjectRepository } from "./project-repository";
import { RepositorySnapshot } from "./repository-snapshot";

vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => null }));

const preview = { url: "https://booking-git-main.example.test", title: "New preview ready to look at", at: "2026-11-29T10:00:00Z" };

const member: RepositoryPage = {
  project_id: 5,
  viewer_role: "member",
  configured: true,
  installation: { account_login: "acme-org", account_type: "Organization", active: true },
  repository: {
    full_name: "acme-org/booking", html_url: "https://github.com/acme-org/booking", default_branch: "main",
    created_by_nextnode: true, connected: true, transfer_to: null, repo_admin: null,
  },
  project_state: "active",
  nda: { version: "draft-1", text: "To be defined", accepted: true, required: true },
  my_github_login: "bo-gh",
  my_access: "push",
  my_access_state: "joined",
  invitation_url: "https://github.com/acme-org/booking/invitations",
  my_first_pull_request_url: null,
  latest_preview: preview,
  needs_github_login: false,
  activity: [],
  actions: [],
};

const client: RepositoryPage = { ...member, viewer_role: "client", nda: { ...member.nda, required: false }, my_github_login: null };

const apiReturning = (page: RepositoryPage | null) =>
  ({
    get: vi.fn(async () => (page ? { ok: true, data: page } : { ok: false, error: { code: "NOT_FOUND", message: "No." } })),
    post: vi.fn(),
  }) as unknown as BrowserApi;

describe("Getting started and the latest preview", () => {
  it("shows a developer their checklist with the next step's link, and the preview", async () => {
    render(<ProjectRepository projectId="5" api={apiReturning(member)} />);
    expect(await screen.findByRole("heading", { name: "Getting started" })).toBeInTheDocument();
    expect(screen.getByText("3 of 4 done. Each step ticks itself.")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Getting started progress" })).toHaveAttribute("aria-valuenow", "3");
    expect(screen.getByRole("link", { name: /Open the code in your browser/ })).toHaveAttribute(
      "href",
      "https://github.dev/acme-org/booking",
    );
    expect(screen.getByRole("link", { name: /Try the latest version/ })).toHaveAttribute("href", preview.url);
  });

  it("gives the client the preview without a checklist", async () => {
    render(<ProjectRepository projectId="5" api={apiReturning(client)} />);
    expect(await screen.findByRole("link", { name: /Try the latest version/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Getting started" })).not.toBeInTheDocument();
  });

  it("puts the preview and the checklist progress on the project card", async () => {
    render(<RepositorySnapshot projectId={5} api={apiReturning(member)} />);
    expect(await screen.findByText("Getting started: 3 of 4 done")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Try the latest version/ })).toBeInTheDocument();
  });

  it("stays out of the way when there's nothing to show or the repository can't be read", async () => {
    const { container, rerender } = render(<RepositorySnapshot projectId={5} api={apiReturning(null)} />);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container).toBeEmptyDOMElement();
    rerender(<RepositorySnapshot projectId={6} api={apiReturning({ ...client, latest_preview: null })} />);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container).toBeEmptyDOMElement();
  });
});
