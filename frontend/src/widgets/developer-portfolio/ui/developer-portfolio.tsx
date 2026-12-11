import type { ReactNode } from "react";

import { paragraphs, type PortfolioData } from "../model/portfolio-data";
import { ExperienceSection } from "./experience-section";
import { FeaturedProjects } from "./featured-projects";
import { EmptyNote, PortfolioSection } from "./portfolio-section";
import { ProfileCard } from "./profile-card";
import { ReferencesSection } from "./references-section";

type Props = PortfolioData & {
  /** Under the name: the owner's edit button, or the invite actions. */
  actions?: ReactNode;
  /** The developer's rating, at the top of "Rating & references" (signed-in pages). */
  rating?: ReactNode;
  /** Uploaded certificate files with their preview (signed-in pages). */
  certificates?: ReactNode;
  /** How to get in touch, under the rules for whoever is looking. */
  contact: ReactNode;
  /** The repository link's words. Pages anyone may open say "Code". */
  codeLinkLabel?: string;
};

/**
 * Every developer's portfolio uses this one layout: a profile card on the left
 * (it stays in view on wide screens) and their work on the right, each part
 * its own card; on phones it is one column. Content is only what the developer
 * saved; a missing part gets a short note (or, for its owner, how to add it),
 * never invented filler.
 */
export function DeveloperPortfolio({
  actions,
  rating,
  certificates,
  contact,
  codeLinkLabel = "Repository",
  ...data
}: Props) {
  const { portfolio, isOwner } = data;
  const bio = paragraphs(portfolio.bio);
  const projectCount = (data.shipped?.ok ? data.shipped.data.results.length : 0) + portfolio.projects.length;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:gap-8">
      <ProfileCard portfolio={portfolio} resumeUrl={data.resumeUrl} actions={actions} />

      <div className="min-w-0 space-y-6">
        <p className="text-3xl leading-tight font-bold tracking-tight text-balance break-words sm:text-4xl">
          {portfolio.headline}
        </p>

        {data.references ? (
          <PortfolioSection id="references" aside={rating}>
            <ReferencesSection references={data.references} isOwner={isOwner} />
          </PortfolioSection>
        ) : null}

        <PortfolioSection
          id="projects"
          aside={projectCount ? `${projectCount} ${projectCount === 1 ? "project" : "projects"}` : null}
        >
          <FeaturedProjects
            shipped={data.shipped}
            isOwner={isOwner}
            projects={portfolio.projects}
            codeLinkLabel={codeLinkLabel}
          />
        </PortfolioSection>

        <PortfolioSection id="about">
          {bio.length ? (
            <div className="max-w-prose space-y-4 leading-relaxed text-muted-foreground">
              {bio.map((p, i) => (
                <p key={i} className="whitespace-pre-line break-words">
                  {p}
                </p>
              ))}
            </div>
          ) : (
            <EmptyNote>{isOwner ? "Add a short bio on the edit page." : "No bio yet."}</EmptyNote>
          )}
        </PortfolioSection>

        <PortfolioSection id="experience">
          <ExperienceSection experience={portfolio.experience} certificates={certificates} isOwner={isOwner} />
        </PortfolioSection>

        <PortfolioSection id="contact">
          <div className="space-y-4 text-sm text-muted-foreground">{contact}</div>
          <p className="text-xs text-muted-foreground">Links are shown as the developer entered them.</p>
        </PortfolioSection>
      </div>
    </div>
  );
}
