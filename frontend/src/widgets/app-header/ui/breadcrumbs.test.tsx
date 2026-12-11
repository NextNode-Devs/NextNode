import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Breadcrumbs } from "./breadcrumbs";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

describe("Breadcrumbs", () => {
  it("links each level that has a page, and shows the others as text", () => {
    nav.pathname = "/projects/12/deposit/return";
    render(<Breadcrumbs />);
    expect(screen.getByRole("link", { name: "Projects" })).toHaveAttribute("href", "/projects");
    expect(screen.getByRole("link", { name: "Project" })).toHaveAttribute("href", "/projects/12");
    // `/projects/12/deposit` has no page: a link there would 404 (and be prefetched).
    expect(screen.getByText("Deposit")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Deposit" })).toBeNull();
  });

  it("names the Teams page", () => {
    nav.pathname = "/teams";
    render(<Breadcrumbs />);
    expect(screen.getByText("Teams")).toBeInTheDocument();
  });
});
