/** Mirrors the #2 portfolio and directory responses (`/api/developers/…`).
 * Links are shown as the developer entered them; nothing here is "verified". */

export type Skill = { key: string; label: string };

export type ProjectLink = {
  title: string;
  repository_url: string;
  demo_url: string | null;
  /** What the developer did on it, e.g. "Frontend lead"; `""` when not given. */
  role: string;
  description: string;
};

export type ExperienceKind = "work" | "education" | "certification" | "achievement";

/** One entry under "Experience & education", as the developer entered it; never checked or "verified". */
export type ExperienceEntry = {
  kind: ExperienceKind;
  title: string;
  /** Employer, school or issuer; `""` when not given. */
  organization: string;
  /** Free text, e.g. "2022 - Present"; `""` when not given. */
  period: string;
  description: string;
};

export const EXPERIENCE_KIND_LABEL: Record<ExperienceKind, string> = {
  work: "Work",
  education: "Education",
  certification: "Certification",
  achievement: "Achievement",
};

/** `GET /api/developers/{id}/` and `/api/developers/me/portfolio/`. */
export type Portfolio = {
  account_id: number;
  display_name: string;
  /** The profile picture (hosted by the sign-in service); `null` when there is none. */
  avatar_url: string | null;
  headline: string;
  bio: string;
  github_username: string | null;
  github_url: string | null;
  skills: Skill[];
  projects: ProjectLink[];
  resume_url: string | null;
  is_available: boolean;
  /** `""` when not given. */
  location: string;
  linkedin_url: string | null;
  website_url: string | null;
  experience: ExperienceEntry[];
  /** Drives the edit controls only; the API enforces ownership itself. */
  is_owner: boolean;
};

/**
 * `GET /api/share/portfolios/{token}/` (NN-47): what anyone with a share link
 * sees, signed in or not. The API sends an allow-list: no account id, resume
 * link, certificates, ratings, references, shipped projects or email.
 */
export type PublicPortfolio = Pick<
  Portfolio,
  | "display_name"
  | "avatar_url"
  | "headline"
  | "bio"
  | "github_username"
  | "github_url"
  | "skills"
  | "projects"
  | "is_available"
  | "location"
  | "linkedin_url"
  | "website_url"
  | "experience"
>;

/** One result in `GET /api/developers/`. */
export type DeveloperCard = {
  account_id: number;
  display_name: string;
  headline: string;
  skills: Skill[];
  is_available: boolean;
  project_count: number;
  /** When the account was created. */
  joined_at: string | null;
  /** Account created within the past 15 days (`NEW_TALENT_DAYS`); worked out by the API. */
  is_new_talent: boolean;
};

export type DirectoryPage = {
  results: DeveloperCard[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
};

/** The backend's limits (`nextnode.domain.accounts`), mirrored so the form
 * catches mistakes before saving. The backend stays the authority. */
export const PORTFOLIO_LIMITS = {
  headline: 120,
  bio: 2000,
  projectTitle: 80,
  projectRole: 60,
  projectDescription: 300,
  url: 200,
  projects: 6,
  location: 80,
  experience: 12,
  experienceTitle: 100,
  experienceOrganization: 100,
  experiencePeriod: 40,
  experienceDescription: 500,
  search: 100,
  skillFilters: 10,
} as const;
