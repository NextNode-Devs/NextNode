import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";

import type { Portfolio } from "@/entities/developer";

import { actionsFor, PortfolioActions } from "./portfolio-actions";

const PORTFOLIO: Portfolio = {
  account_id: 7,
  display_name: "Ada Lovelace",
  avatar_url: null,
  headline: "Full-stack developer",
  bio: "I build things.",
  github_username: "ada",
  github_url: "https://github.com/ada",
  skills: [{ key: "react", label: "React" }],
  projects: [],
  resume_url: null,
  is_available: true,
  location: "",
  linkedin_url: null,
  website_url: null,
  experience: [],
  is_owner: false,
};

describe("PortfolioActions (the slot #4 and #5 fill)", () => {
  it("is never shown to the portfolio's owner", () => {
    for (const viewerRole of ["client", "developer"] as const) {
      const { container, unmount } = render(<PortfolioActions portfolio={{ ...PORTFOLIO, is_owner: true }} viewerRole={viewerRole} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("offers clients #4's invite to lead and developers #5's invite to their team, kept apart", () => {
    const [lead] = actionsFor(PORTFOLIO, "client") as ReactElement<{ developerId: number }>[];
    expect(lead.key).toBe("invite-to-lead");
    expect(lead.props.developerId).toBe(7);
    const [team] = actionsFor(PORTFOLIO, "developer") as ReactElement<{ developerId: number }>[];
    expect(team.key).toBe("invite-to-team");
    expect(team.props.developerId).toBe(7);
  });
});
