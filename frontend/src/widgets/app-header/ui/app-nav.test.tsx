import { render, screen, within } from "@testing-library/react";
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
const viewer = (role: NavViewer["role"]): NavViewer => ({ role, sections: SECTIONS[role] });

const nav = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

const links = () => screen.getAllByRole("link").map((link) => link.textContent);

describe("AppNav", () => {
  beforeEach(() => {
    nav.pathname = "/dashboard";
  });

  it("nests a developer's dashboard sections, conversations included, under Dashboard", () => {
    render(<AppNav viewer={viewer("developer")} />);
    const dashboard = screen.getByRole("link", { name: "Dashboard" }).closest("li")!;
    expect(
      within(dashboard)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Dashboard", "Invitations", "Applications", "My projects", "Conversations", "Your portfolio"]);
    expect(screen.getByRole("link", { name: "Conversations" })).toHaveAttribute("href", "/conversations");
    expect(links()).toContain("Propose an idea");
    expect(links()).not.toContain("Post a job");
  });

  it("gives a client no invitations or portfolio, and a way to post briefs and jobs", () => {
    render(<AppNav viewer={viewer("client")} />);
    expect(links()).not.toContain("Invitations");
    expect(links()).not.toContain("Your portfolio");
    expect(links()).toEqual(expect.arrayContaining(["Post a brief", "Post a job", "Notifications"]));
  });

  it("lists every place once", () => {
    render(<AppNav viewer={viewer("developer")} />);
    const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it.each([
    ["/dashboard", "Dashboard"],
    ["/dashboard/applications", "Applications"],
    ["/conversations/12", "Conversations"],
    ["/projects/12/team", "Projects"],
    ["/projects/new", "Propose an idea"],
    ["/developers/me/edit", "Developers"],
  ])("marks only the link %s belongs to", (pathname, name) => {
    nav.pathname = pathname;
    render(<AppNav viewer={viewer("developer")} />);
    const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual([name]);
  });

  it("has no links for someone without an account yet", () => {
    render(<AppNav viewer={null} />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});
