import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SharePortfolioCard } from "./share-portfolio-card";

const toast = vi.fn();
vi.mock("@/shared/lib/toast", () => ({ toast: (input: unknown) => toast(input) }));

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }));
vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => api }));

const MINE = "/api/developers/me/portfolio/share/";
const TOKEN = "a".repeat(43);
const NEWER = "b".repeat(43);
const ok = <T,>(data: T) => ({ ok: true as const, data });
const fail = (code: string, message: string) => ({ ok: false as const, error: { code, message } });
const NONE = ok({ token: null, created_at: null });
const shared = (token: string) => ok({ token, created_at: "2026-12-06T16:00:00Z" });
const urlFor = (token: string) => `${window.location.origin}/share/portfolios/${token}`;

describe("SharePortfolioCard", () => {
  beforeEach(() => {
    toast.mockClear();
    api.get.mockReset();
    api.post.mockReset();
    api.delete.mockReset();
  });

  it("loads, then offers to make a link when nothing is shared yet", async () => {
    api.get.mockResolvedValue(NONE);
    render(<SharePortfolioCard />);
    expect(screen.getByRole("status", { name: "Loading your share link" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Create share link" })).toBeEnabled();
    expect(screen.getByText("Your portfolio isn't shared yet")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith(MINE);
  });

  it("says what is public and what stays private", async () => {
    api.get.mockResolvedValue(NONE);
    render(<SharePortfolioCard />);
    await screen.findByRole("button", { name: "Create share link" });
    expect(screen.getByText(/certificates, resume, ratings and references stay private/)).toBeInTheDocument();
  });

  it("makes a link, shows it in full and moves focus to it", async () => {
    const user = userEvent.setup();
    api.get.mockResolvedValue(NONE);
    api.post.mockResolvedValue(shared(TOKEN));
    render(<SharePortfolioCard />);
    await user.click(await screen.findByRole("button", { name: "Create share link" }));
    expect(api.post).toHaveBeenCalledWith(MINE);
    const field = await screen.findByRole("textbox", { name: "Your share link" });
    await vi.waitFor(() => expect(field).toHaveValue(urlFor(TOKEN)));
    await vi.waitFor(() => expect(field).toHaveFocus());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Share link made", tone: "success" }));
    expect(screen.getByRole("link", { name: /Preview/ })).toHaveAttribute("href", `/share/portfolios/${TOKEN}`);
  });

  it("asks before making a new link, because the old one stops working", async () => {
    const user = userEvent.setup();
    api.get.mockResolvedValue(shared(TOKEN));
    api.post.mockResolvedValue(shared(NEWER));
    render(<SharePortfolioCard />);
    await user.click(await screen.findByRole("button", { name: "Make a new link" }));
    const dialog = screen.getByRole("dialog", { name: "Make a new share link?" });
    expect(api.post).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Make new link" }));
    await vi.waitFor(() => expect(screen.getByRole("textbox", { name: "Your share link" })).toHaveValue(urlFor(NEWER)));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "New share link made" }));
  });

  it("turns the link off after confirming, then offers to make one again", async () => {
    const user = userEvent.setup();
    api.get.mockResolvedValue(shared(TOKEN));
    api.delete.mockResolvedValue(NONE);
    render(<SharePortfolioCard />);
    await user.click(await screen.findByRole("button", { name: "Turn off link" }));
    const dialog = screen.getByRole("dialog", { name: "Turn off your share link?" });
    await user.click(within(dialog).getByRole("button", { name: "Turn off link" }));
    expect(api.delete).toHaveBeenCalledWith(MINE);
    const create = await screen.findByRole("button", { name: "Create share link" });
    await vi.waitFor(() => expect(create).toHaveFocus());
    expect(screen.queryByRole("textbox", { name: "Your share link" })).not.toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Share link turned off", tone: "success" }));
  });

  it("closes the dialog with Esc and changes nothing", async () => {
    const user = userEvent.setup();
    api.get.mockResolvedValue(shared(TOKEN));
    render(<SharePortfolioCard />);
    const opener = await screen.findByRole("button", { name: "Turn off link" });
    await user.click(opener);
    await user.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await vi.waitFor(() => expect(opener).toHaveFocus());
    expect(api.delete).not.toHaveBeenCalled();
  });

  it("keeps the link and says why when turning it off fails", async () => {
    const user = userEvent.setup();
    api.get.mockResolvedValue(shared(TOKEN));
    api.delete.mockResolvedValue(fail("UNREACHABLE", "The API could not be reached."));
    render(<SharePortfolioCard />);
    await user.click(await screen.findByRole("button", { name: "Turn off link" }));
    const dialog = screen.getByRole("dialog", { name: "Turn off your share link?" });
    await user.click(within(dialog).getByRole("button", { name: "Turn off link" }));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't turn off the link", description: "The API could not be reached.", tone: "error" }),
    );
    expect(screen.getByRole("dialog", { name: "Turn off your share link?" })).toBeInTheDocument();
    // Behind the open dialog, so hidden from the accessibility tree for now.
    expect(screen.getByRole("textbox", { name: "Your share link", hidden: true })).toHaveValue(urlFor(TOKEN));
  });

  it("shows an error with a way to try again", async () => {
    const user = userEvent.setup();
    api.get.mockResolvedValueOnce(fail("UNREACHABLE", "The API could not be reached.")).mockResolvedValueOnce(NONE);
    render(<SharePortfolioCard />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load your share link.");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Create share link" })).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("explains a refusal instead of offering controls that won't work", async () => {
    api.get.mockResolvedValue(fail("FORBIDDEN", "Only developer accounts have a portfolio."));
    render(<SharePortfolioCard />);
    expect(await screen.findByText("Only developer accounts have a portfolio.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create share link" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});
