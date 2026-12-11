import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Portfolio, ShippedProjects } from "@/entities/developer";

import { DeveloperPortfolio } from "./developer-portfolio";

const PORTFOLIO: Portfolio = {
  account_id: 7,
  display_name: "Alex Morgan",
  avatar_url: null,
  headline: "Full-Stack Developer",
  bio: "I build web apps.\n\nI like small teams.",
  github_username: "alex",
  github_url: "https://github.com/alex",
  skills: ["React", "Next.js", "Python", "Django", "PostgreSQL", "Docker", "Haskell"].map((label) => ({
    key: label.toLowerCase(),
    label,
  })),
  projects: [
    {
      title: "Engine",
      repository_url: "https://github.com/alex/engine",
      demo_url: "https://engine.example.com",
      role: "Solo developer",
      description: "A game engine.",
    },
    {
      title: "Notes",
      repository_url: "https://github.com/alex/notes",
      demo_url: "javascript:alert(1)",
      role: "",
      description: "",
    },
  ],
  resume_url: "https://example.com/cv.pdf",
  is_available: true,
  location: "Toronto, Canada",
  linkedin_url: "https://www.linkedin.com/in/alex",
  website_url: null,
  experience: [
    { kind: "work", title: "Developer", organization: "Acme", period: "2022 - Present", description: "Built the API." },
    {
      kind: "education",
      title: "BSc Computer Science",
      organization: "Humber",
      period: "2018 - 2022",
      description: "",
    },
    { kind: "certification", title: "AWS Cloud Practitioner", organization: "", period: "", description: "" },
  ],
  is_owner: false,
};

const SHIPPED: ShippedProjects = {
  results: [
    {
      project_id: 3,
      title: "Clinic booking",
      summary: "Bookings for a clinic.",
      role: "lead",
      tech_stack: [{ key: "next.js", label: "Next.js" }],
      shipped_at: "2026-11-02T12:00:00Z",
    },
  ],
  hidden_confidential_count: null,
};

const contact = <p>Contact through NextNode.</p>;

describe("DeveloperPortfolio", () => {
  it("leads with who the developer is: picture, name, title, location and labelled links", () => {
    const withPicture = { ...PORTFOLIO, avatar_url: "https://img.clerk.com/alex" };
    render(<DeveloperPortfolio portfolio={withPicture} resumeUrl={PORTFOLIO.resume_url} contact={contact} />);
    expect(screen.getByRole("heading", { level: 1, name: "Alex Morgan" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Alex Morgan's profile picture" })).toHaveAttribute(
      "src",
      "https://img.clerk.com/alex",
    );
    expect(screen.getByText("Full-Stack Developer")).toBeInTheDocument();
    expect(screen.getByText("Toronto, Canada")).toBeInTheDocument();
    expect(screen.getByText("Available for work")).toBeInTheDocument();
    const links = within(screen.getByRole("list", { name: "Links" })).getAllByRole("link");
    expect(links.map((a) => a.textContent?.replace(" (opens in a new tab)", ""))).toEqual([
      "GitHub · alex",
      "LinkedIn",
      "Résumé",
    ]);
    for (const a of links) {
      expect(a).toHaveAttribute("target", "_blank");
      expect(a.getAttribute("rel")).toContain("noopener");
    }
  });

  it("shows NextNode projects first, marked, then the developer's own; never a non-web link", () => {
    render(<DeveloperPortfolio portfolio={PORTFOLIO} shipped={{ ok: true, data: SHIPPED }} contact={contact} />);
    const projects = within(screen.getByRole("region", { name: "Featured projects" }));
    const titles = projects.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(titles).toEqual(["Clinic booking", "Engine", "Notes"]);
    expect(projects.getByText("Built on NextNode")).toBeInTheDocument();
    expect(projects.getByText("Role: Team Lead")).toBeInTheDocument();
    expect(projects.getByText("Role: Solo developer")).toBeInTheDocument();
    expect(projects.getAllByRole("link", { name: /Live demo/ })).toHaveLength(1);
  });

  it("groups only the developer's own skills", () => {
    render(<DeveloperPortfolio portfolio={PORTFOLIO} contact={contact} />);
    const skills = within(screen.getByRole("region", { name: "Skills and tools" }));
    expect(skills.getAllByRole("term").map((t) => t.textContent)).toEqual([
      "Frontend",
      "Backend",
      "Databases",
      "Tools & Cloud",
      "Other",
    ]);
    expect(skills.getByRole("list", { name: "Other skills" })).toHaveTextContent("Haskell");
    expect(screen.queryByRole("img", { name: /profile picture/ })).not.toBeInTheDocument(); // initials instead
  });

  it("lays out work, education and credentials as timelines, with uploaded certificates", () => {
    render(<DeveloperPortfolio portfolio={PORTFOLIO} certificates={<p>certificate files</p>} contact={contact} />);
    const experience = within(screen.getByRole("region", { name: "Experience & education" }));
    expect(experience.getByRole("heading", { name: "Work experience" })).toBeInTheDocument();
    expect(experience.getByText("Acme", { exact: false })).toBeInTheDocument();
    expect(experience.getByRole("heading", { name: "Education" })).toBeInTheDocument();
    expect(experience.getByText("AWS Cloud Practitioner")).toBeInTheDocument();
    expect(experience.getByText("certificate files")).toBeInTheDocument();
  });

  it("handles a new, nearly empty portfolio without inventing anything", () => {
    const empty = {
      ...PORTFOLIO,
      skills: [],
      bio: "",
      projects: [],
      experience: [],
      location: "",
      github_url: null,
      linkedin_url: null,
      is_available: false,
    };
    render(
      <DeveloperPortfolio
        portfolio={empty}
        shipped={{ ok: true, data: { results: [], hidden_confidential_count: null } }}
        contact={contact}
      />,
    );
    expect(screen.getByText("No bio yet.")).toBeInTheDocument();
    expect(screen.getByText("No projects added yet.")).toBeInTheDocument();
    expect(screen.getByText("No experience or education added yet.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Links" })).not.toBeInTheDocument();
    expect(screen.getByText("No skills added yet.", { exact: false })).toBeInTheDocument();
    expect(screen.queryByText("Available for work")).not.toBeInTheDocument();
  });

  it("tells the owner how to fill an empty part, and about hidden confidential projects", () => {
    const owner = { ...PORTFOLIO, bio: "", projects: [], experience: [] };
    const hidden = { ok: true as const, data: { results: [], hidden_confidential_count: 2 } };
    render(<DeveloperPortfolio portfolio={owner} isOwner shipped={hidden} contact={contact} />);
    expect(screen.getByText("Add a short bio on the edit page.")).toBeInTheDocument();
    expect(screen.getByText(/2 confidential projects are kept off your portfolio/)).toBeInTheDocument();
  });

  it("says when a part couldn't load instead of hiding it", () => {
    render(
      <DeveloperPortfolio
        portfolio={PORTFOLIO}
        shipped={{ ok: false, message: "Server down." }}
        references={{ ok: false, message: "Server down." }}
        contact={contact}
      />,
    );
    expect(screen.getByText(/couldn't load the NextNode projects/)).toBeInTheDocument();
    expect(screen.getByText(/couldn't load the references/)).toBeInTheDocument();
  });

  it("never says verified", () => {
    const { container } = render(<DeveloperPortfolio portfolio={PORTFOLIO} contact={contact} />);
    expect(container.textContent?.toLowerCase()).not.toMatch(/\bverified\b/);
  });
});
