import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NavViewer } from "../model/nav";
import { AppNav } from "./app-nav";

const SECTIONS: Record<NavViewer["role"], NavViewer["sections"]> = {
  developer: [
    { id: "invitations", title: "Invitations" },
    { id: "applications", title: "Applications" },
    { id: "my-projects", title: "My projects" },
    { id: "portfolio", title: "Your portfolio" },
  ],
  client: [
    { id: "my-projects", title: "My projects" },
    { id: "applications", title: "Applications" },
  ],
};
const TEAMS = [
  { projectId: 12, title: "Clinic booking app" },
  { projectId: 30, title: "Habit tracker" },
];
const viewer = (role: NavViewer["role"]): NavViewer => ({ role, accountId: 7, sections: SECTIONS[role], teams: TEAMS });

const nav = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

const links = () => screen.getAllByRole("link").map((link) => link.textContent);

describe("AppNav", () => {
  beforeEach(() => {
    nav.pathname = "/dashboard";
  });

  it("puts a developer's places in labelled groups, account pinned at the bottom", () => {
    render(<AppNav viewer={viewer("developer")} support={<button type="button">Contact support</button>} />);
    const group = (name: string) =>
      within(screen.getByRole("list", { name }))
        .getAllByRole("link")
        .map((link) => link.textContent);
    expect(links().slice(0, 4)).toEqual(["Dashboard", "Teams", "Clinic booking app", "Habit tracker"]);
    expect(screen.getByRole("link", { name: "Clinic booking app" })).toHaveAttribute("href", "/projects/12");
    expect(group("Explore")).toEqual(["Projects", "Propose an idea", "Jobs", "Developers"]);
    expect(group("Account")).toEqual(["Your portfolio", "Edit portfolio", "Settings"]);
    expect(links()).not.toContain("Conversations"); // the chat bubble has them
    expect(screen.getByRole("button", { name: "Contact support" })).toBeInTheDocument();
    expect(links()).not.toContain("Post a job");
  });

  it("no longer lists the dashboard's projects, applications and invitations: they are Teams' tabs", () => {
    render(<AppNav viewer={viewer("developer")} />);
    expect(links()).not.toEqual(expect.arrayContaining(["My projects"]));
    expect(links()).not.toContain("Applications");
    expect(links()).not.toContain("Invitations");
  });

  it("names at most six teams, and still links Teams when there are none", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ projectId: i + 1, title: `Team ${i + 1}` }));
    const { unmount } = render(<AppNav viewer={{ ...viewer("developer"), teams: many }} />);
    expect(links().filter((name) => name?.startsWith("Team "))).toHaveLength(6);
    unmount();
    render(<AppNav viewer={{ ...viewer("developer"), teams: [] }} />);
    expect(screen.getByRole("link", { name: "Teams" })).toHaveAttribute("href", "/teams");
  });

  it("gives a client no invitations or portfolio, and a way to post briefs and jobs", () => {
    render(<AppNav viewer={viewer("client")} />);
    expect(links()).not.toContain("Invitations");
    expect(links()).not.toContain("Your portfolio");
    expect(links()).toEqual(expect.arrayContaining(["Post a brief", "Post a job", "Settings"]));
  });

  it("lists every place once", () => {
    render(<AppNav viewer={viewer("developer")} />);
    const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it.each([
    ["/dashboard", "Dashboard"],
    ["/teams", "Teams"],
    ["/dashboard/applications", "Teams"],
    ["/projects/12/team", "Clinic booking app"],
    ["/projects/99", "Projects"],
    ["/projects/new", "Propose an idea"],
    ["/developers/me/edit", "Edit portfolio"],
    ["/developers/12", "Developers"],
    ["/developers/7", "Your portfolio"],
    ["/settings", "Settings"],
  ])("marks only the link %s belongs to", (pathname, name) => {
    nav.pathname = pathname;
    render(<AppNav viewer={viewer("developer")} />);
    const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual([name]);
  });

  it("folds a group away, but never the one holding the page you're on", async () => {
    const { unmount } = render(<AppNav viewer={viewer("developer")} />);
    const explore = screen.getByRole("button", { name: "Explore" });
    fireEvent.click(explore);
    expect(explore).toHaveAttribute("aria-expanded", "false");
    // Folded with a class (CSS isn't applied in tests), so check the list's wrapper.
    expect(screen.getByRole("link", { name: "Jobs" }).closest("[id]")).toHaveClass("hidden");
    unmount();
    nav.pathname = "/jobs";
    render(<AppNav viewer={viewer("developer")} />);
    const holding = screen.getByRole("button", { name: "Explore" });
    expect(holding).toBeDisabled();
    expect(holding).toHaveAttribute("aria-expanded", "true");
  });

  it("has no links for someone without an account yet", () => {
    render(<AppNav viewer={null} />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});
