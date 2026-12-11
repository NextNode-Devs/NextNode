import type { PublicPortfolio, ShippedProjects } from "@/entities/developer";
import type { TeamLeadReference } from "@/entities/rating";

/** A part of the page that loads on its own: shown, or an error sentence in its place. */
export type Loaded<T> = { ok: true; data: T } | { ok: false; message: string };

/** Every page uses this one layout; the share page simply leaves out what only signed-in users may see. */
export type PortfolioData = {
  portfolio: PublicPortfolio;
  /** NextNode projects the developer finished. Left out on the public share page. */
  shipped?: Loaded<ShippedProjects>;
  /** Team Lead references. Left out on the public share page. */
  references?: Loaded<TeamLeadReference[]>;
  /** The résumé link. Never on the public share page. */
  resumeUrl?: string | null;
  /** The person looking is the developer: empty states tell them how to fill a section. */
  isOwner?: boolean;
};

export type SectionId = "about" | "projects" | "experience" | "references" | "contact";

export const SECTION_TITLE: Record<SectionId, string> = {
  about: "About",
  projects: "Featured projects",
  experience: "Experience & education",
  references: "Rating & references",
  contact: "Contact",
};

/** "Alex Morgan" → "AM"; one name gives one letter. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((w) => Array.from(w)[0]?.toLocaleUpperCase("en") ?? "").join("") || "?";
}

/** The API accepts only http(s) links; anything else is never made clickable. */
export const isWebLink = (href: string | null | undefined): href is string => !!href && /^https?:\/\//i.test(href);

/** "https://github.com/ada/engine" → "github.com/ada/engine", for a project's cover. */
export function linkLabel(href: string): string {
  try {
    const url = new URL(href);
    return `${url.hostname.replace(/^www\./, "")}${url.pathname.replace(/\/$/, "")}`;
  } catch {
    return href;
  }
}

/** Paragraphs separated by blank lines. */
export const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
