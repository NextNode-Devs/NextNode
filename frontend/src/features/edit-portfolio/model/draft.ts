import type { ExperienceKind, Portfolio } from "@/entities/developer";

/** One project row being edited. `key` keeps React rows stable as rows are added and removed. */
export type ProjectDraft = {
  key: string;
  title: string;
  repository_url: string;
  demo_url: string;
  role: string;
  description: string;
};

/** One experience row being edited; `key` as for projects. */
export type ExperienceDraft = {
  key: string;
  kind: ExperienceKind;
  title: string;
  organization: string;
  period: string;
  description: string;
};

/** The whole form; a save replaces the whole portfolio (`PUT /api/developers/me/portfolio/`). */
export type PortfolioDraft = {
  headline: string;
  bio: string;
  github_username: string;
  skills: string[];
  projects: ProjectDraft[];
  /** Back on the form for the portfolio's "Résumé" link (decision of 9 Dec 2026); never on the public share page. */
  resume_url: string;
  is_available: boolean;
  location: string;
  linkedin_url: string;
  website_url: string;
  experience: ExperienceDraft[];
};

/** Field paths are the API's own (`headline`, `projects.0.title`), so its errors land on the right field. */
export type FieldErrors = Record<string, string>;

export function draftFrom(portfolio: Portfolio): PortfolioDraft {
  return {
    headline: portfolio.headline,
    bio: portfolio.bio,
    github_username: portfolio.github_username ?? "",
    skills: portfolio.skills.map((skill) => skill.label),
    projects: portfolio.projects.map((project, index) => ({
      key: `saved-${index}`,
      title: project.title,
      repository_url: project.repository_url,
      demo_url: project.demo_url ?? "",
      role: project.role ?? "",
      description: project.description ?? "",
    })),
    resume_url: portfolio.resume_url ?? "",
    is_available: portfolio.is_available,
    location: portfolio.location ?? "",
    linkedin_url: portfolio.linkedin_url ?? "",
    website_url: portfolio.website_url ?? "",
    experience: (portfolio.experience ?? []).map((entry, index) => ({ key: `saved-${index}`, ...entry })),
  };
}

const orNull = (text: string) => text.trim() || null;

/** The request body. Blank optional links are sent as `null` ("no link"). */
export function toRequestBody(draft: PortfolioDraft) {
  return {
    headline: draft.headline,
    bio: draft.bio,
    github_username: orNull(draft.github_username),
    skills: draft.skills,
    projects: draft.projects.map((project) => ({
      title: project.title,
      repository_url: project.repository_url,
      demo_url: orNull(project.demo_url),
      role: project.role,
      description: project.description,
    })),
    resume_url: orNull(draft.resume_url),
    is_available: draft.is_available,
    location: draft.location,
    linkedin_url: orNull(draft.linkedin_url),
    website_url: orNull(draft.website_url),
    experience: draft.experience.map(({ kind, title, organization, period, description }) => ({
      kind,
      title,
      organization,
      period,
      description,
    })),
  };
}

/** The API's `fields` (lists of messages) → one message per field. */
export function fieldErrorsFromApi(fields: Record<string, string[]> | undefined): FieldErrors {
  const errors: FieldErrors = {};
  for (const [path, messages] of Object.entries(fields ?? {})) {
    if (messages[0]) errors[path] = messages[0];
  }
  return errors;
}
