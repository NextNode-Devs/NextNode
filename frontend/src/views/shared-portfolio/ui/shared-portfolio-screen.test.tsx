import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicPortfolio } from "@/entities/developer";

import { SharedPortfolioScreen } from "./shared-portfolio-screen";

const browser = vi.hoisted(() => ({ get: vi.fn(), tokensSent: [] as (string | null)[] }));
vi.mock("@/shared/api/browser-client", () => ({
  createBrowserApi: (getToken: () => Promise<string | null>) => ({
    get: async (path: string) => {
      browser.tokensSent.push(await getToken());
      return browser.get(path);
    },
  }),
}));

const TOKEN = "t".repeat(43);
const PORTFOLIO: PublicPortfolio = {
  display_name: "Ada Lovelace",
  avatar_url: null,
  headline: "Full-stack developer",
  bio: "I build things.",
  github_username: "ada",
  github_url: "https://github.com/ada",
  skills: [{ key: "react", label: "React" }],
  projects: [
    { title: "Engine", repository_url: "https://github.com/ada/engine", demo_url: null, role: "", description: "" },
  ],
  is_available: true,
  location: "Toronto, Canada",
  linkedin_url: null,
  website_url: null,
  experience: [],
};
const fail = (code: string, message: string) => ({ ok: false as const, error: { code, message } });

describe("SharedPortfolioScreen", () => {
  beforeEach(() => {
    browser.get.mockReset();
    browser.tokensSent.length = 0;
  });

  it("shows the portfolio read-only, in client wording, without sending a session token", async () => {
    browser.get.mockResolvedValue({ ok: true, data: PORTFOLIO });
    render(<SharedPortfolioScreen token={TOKEN} />);
    expect(screen.getByRole("status", { name: "Loading the portfolio" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: "Ada Lovelace" })).toBeInTheDocument();
    expect(browser.get).toHaveBeenCalledWith(`/api/share/portfolios/${TOKEN}/`);
    expect(browser.tokensSent).toEqual([null]);
    expect(screen.getByRole("note")).toHaveTextContent("Ada Lovelace shared this link with you.");
    // B7: anyone may open it, so the repository is a "Code link".
    expect(screen.getByRole("link", { name: /Code link/ })).toHaveAttribute("href", "https://github.com/ada/engine");
    expect(screen.queryByRole("link", { name: /Repository/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Edit portfolio/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    // Never on the public page: the résumé, references or NextNode project history.
    expect(screen.queryByRole("link", { name: /Résumé/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "References" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign up for NextNode" })).toHaveAttribute("href", "/sign-up");
  });

  it("says a revoked or unknown link doesn't work, with a way forward", async () => {
    browser.get.mockResolvedValue(fail("NOT_FOUND", "This portfolio link doesn't work."));
    render(<SharedPortfolioScreen token={TOKEN} />);
    expect(await screen.findByRole("heading", { level: 1, name: "This portfolio link doesn't work" })).toBeInTheDocument();
    expect(screen.getByText(/Ask the developer who sent it for a new link/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to NextNode" })).toHaveAttribute("href", "/");
  });

  it("shows other failures (offline, too many requests) with a way to try again", async () => {
    const user = userEvent.setup();
    browser.get
      .mockResolvedValueOnce(fail("THROTTLED", "Request was throttled."))
      .mockResolvedValueOnce({ ok: true, data: PORTFOLIO });
    render(<SharedPortfolioScreen token={TOKEN} />);
    expect(await screen.findByRole("heading", { name: "We couldn't load this portfolio" })).toBeInTheDocument();
    expect(screen.getByText("Request was throttled.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Ada Lovelace" })).toBeInTheDocument();
  });
});
