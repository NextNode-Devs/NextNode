import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { rememberInstallState } from "@/entities/repository";

import { GitHubSetupView } from "./github-setup-view";

const replace = vi.fn();
const post = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => ({ post }) }));

beforeEach(() => {
  replace.mockClear();
  post.mockReset();
  post.mockResolvedValue({ ok: true, data: { project_id: 113 } });
  window.sessionStorage.clear();
});

describe("GitHubSetupView", () => {
  it("finishes with the state GitHub sent back and returns to the project", async () => {
    render(<GitHubSetupView installationId="42" state="signed-by-github" />);
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/api/github/installations/", { installation_id: 42, state: "signed-by-github" }),
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/projects/113/repository"));
  });

  it("uses this tab's state when GitHub drops it (two-step check, or already installed)", async () => {
    rememberInstallState("https://github.com/apps/nextnode-projects/installations/new?state=kept-state");
    render(<GitHubSetupView installationId="42" state={null} />);
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/api/github/installations/", { installation_id: 42, state: "kept-state" }),
    );
    await waitFor(() => expect(window.sessionStorage.length).toBe(0)); // used once, then forgotten
  });

  it("says the link is incomplete when there is no state anywhere", async () => {
    render(<GitHubSetupView installationId="42" state={null} />);
    expect(await screen.findByText(/link from GitHub is incomplete/)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("refuses a missing installation id without calling the server", () => {
    render(<GitHubSetupView installationId={null} state="signed" />);
    expect(screen.getByText(/link from GitHub is incomplete/)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("shows the server's refusal", async () => {
    post.mockResolvedValue({ ok: false, error: { code: "FORBIDDEN", message: "This GitHub install was started by someone else." } });
    render(<GitHubSetupView installationId="42" state="signed" />);
    expect(await screen.findByText("This GitHub install was started by someone else.")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});
