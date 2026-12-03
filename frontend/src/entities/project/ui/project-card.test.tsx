import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ProjectCard as ProjectCardData } from "../model/project";
import { ProjectCard } from "./project-card";

const card = (overrides: Partial<ProjectCardData> = {}): ProjectCardData => ({
  id: 3,
  kind: "developer",
  status: "Posted",
  title: "Open-source deploy CLI",
  tech_stack: [],
  target_delivery_date: "2027-03-01",
  owner: { account_id: 1, display_name: "Linus" },
  lead: { account_id: 1, display_name: "Linus" },
  needs_lead: false,
  open_spots: 2,
  created_at: null,
  star_count: 12,
  starred_by_me: false,
  ...overrides,
});

describe("ProjectCard stars (NN-44)", () => {
  it("shows the client star count on developer projects", () => {
    render(<ProjectCard project={card()} />);
    expect(screen.getByText("12 client stars")).toBeInTheDocument();
  });

  it("shows nothing at 0 and never on client briefs", () => {
    const { rerender } = render(<ProjectCard project={card({ star_count: 0 })} />);
    expect(screen.queryByText(/client stars?/)).toBeNull();
    rerender(<ProjectCard project={card({ kind: "client", star_count: 3, proposed_budget_cents: 400_000 })} />);
    expect(screen.queryByText(/client stars?/)).toBeNull();
  });
});
