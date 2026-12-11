import { ChevronRightIcon, CodeIcon, FileTextIcon, GlobeIcon, MapPinIcon, UserRoundIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { PublicPortfolio } from "@/entities/developer";
import { groupSkills } from "@/entities/skill";
import { Badge } from "@/shared/ui/shadcn/badge";

import { initialsOf, isWebLink } from "../model/portfolio-data";

type Props = {
  portfolio: PublicPortfolio;
  resumeUrl?: string | null;
  /** The main action under the name: Edit portfolio, or the invite actions. */
  actions?: ReactNode;
};

/** Who the developer is, at a glance: picture, name, where, the main action, their links and skills. */
export function ProfileCard({ portfolio, resumeUrl, actions }: Props) {
  const links = [
    { href: portfolio.github_url, label: "GitHub", detail: portfolio.github_username, icon: <CodeIcon aria-hidden /> },
    { href: portfolio.linkedin_url, label: "LinkedIn", detail: null, icon: <UserRoundIcon aria-hidden /> },
    { href: portfolio.website_url, label: "Website", detail: null, icon: <GlobeIcon aria-hidden /> },
    { href: resumeUrl, label: "Résumé", detail: null, icon: <FileTextIcon aria-hidden /> },
  ].filter((link): link is typeof link & { href: string } => isWebLink(link.href));
  const groups = groupSkills(portfolio.skills);

  return (
    <div className="flex flex-col gap-5 rounded-2xl border bg-card p-5 sm:p-6 lg:sticky lg:top-0">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="relative pb-3">
          {isWebLink(portfolio.avatar_url) ? (
            // A remote image from the sign-in service; a plain img keeps it out of Next's image optimiser.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={portfolio.avatar_url}
              alt={`${portfolio.display_name}'s profile picture`}
              className="size-32 rounded-full border object-cover"
            />
          ) : (
            <div
              aria-hidden
              className="flex size-32 items-center justify-center rounded-full bg-highlight/10 text-4xl font-semibold text-highlight ring-1 ring-highlight/20"
            >
              {initialsOf(portfolio.display_name)}
            </div>
          )}
          {portfolio.is_available ? (
            <span className="absolute bottom-0 left-1/2 -translate-x-1/2 rounded-md bg-success/15 px-2 py-0.5 text-[0.6875rem] font-semibold tracking-wider whitespace-nowrap text-success uppercase ring-2 ring-card">
              Available for work
            </span>
          ) : null}
        </div>
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight break-words">{portfolio.display_name}</h1>
          {portfolio.location ? (
            <p className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
              <MapPinIcon aria-hidden className="size-4 shrink-0" />
              <span className="break-words">{portfolio.location}</span>
            </p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap justify-center gap-2">{actions}</div> : null}
      </div>

      {links.length ? (
        <ul aria-label="Links" className="divide-y rounded-xl border">
          {links.map((link) => (
            <li key={link.label}>
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors outline-none first:rounded-t-xl last:rounded-b-xl hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0"
              >
                {link.icon}
                <span className="flex-1 truncate">
                  {link.label}
                  {link.detail ? <span className="font-normal text-muted-foreground"> · {link.detail}</span> : null}
                </span>
                <ChevronRightIcon aria-hidden className="text-muted-foreground" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      <section aria-labelledby="skills-title" className="space-y-3">
        <h2 id="skills-title" className="text-[0.6875rem] font-semibold tracking-wider text-muted-foreground uppercase">
          Skills and tools
        </h2>
        {groups.length ? (
          <dl className="space-y-3">
            {groups.map((group) => (
              <div key={group.id} className="space-y-1.5">
                <dt className="text-xs text-muted-foreground">{group.label}</dt>
                <dd>
                  <ul aria-label={`${group.label} skills`} className="flex flex-wrap gap-1.5">
                    {group.skills.map((skill) => (
                      <li key={skill.key}>
                        <Badge variant="outline" className="rounded-md">
                          {skill.label}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">No skills added yet.</p>
        )}
      </section>
    </div>
  );
}
