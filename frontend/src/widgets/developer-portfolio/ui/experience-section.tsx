import { AwardIcon, BriefcaseIcon, GraduationCapIcon } from "lucide-react";
import type { ReactNode } from "react";

import { EXPERIENCE_KIND_LABEL, type ExperienceEntry, type ExperienceKind } from "@/entities/developer";

import { EmptyNote } from "./portfolio-section";

type Group = { id: string; title: string; kinds: ExperienceKind[]; icon: ReactNode };

const GROUPS: Group[] = [
  { id: "work", title: "Work experience", kinds: ["work"], icon: <BriefcaseIcon aria-hidden /> },
  { id: "education", title: "Education", kinds: ["education"], icon: <GraduationCapIcon aria-hidden /> },
  {
    id: "credentials",
    title: "Certifications & achievements",
    kinds: ["certification", "achievement"],
    icon: <AwardIcon aria-hidden />,
  },
];

type Props = {
  experience: ExperienceEntry[];
  /** Uploaded certificate files (signed-in pages only), listed with certifications. */
  certificates?: ReactNode;
  isOwner?: boolean;
};

/** Work, education and credentials as timelines, in the order the developer put them. */
export function ExperienceSection({ experience, certificates, isOwner }: Props) {
  const groups = GROUPS.map((g) => ({ ...g, entries: experience.filter((e) => g.kinds.includes(e.kind)) }));
  const shown = groups.filter((g) => g.entries.length || (g.id === "credentials" && certificates));
  if (!shown.length) {
    return (
      <EmptyNote>
        {isOwner
          ? "Add your work experience, education and certifications on the edit page."
          : "No experience or education added yet."}
      </EmptyNote>
    );
  }
  return (
    <div className="space-y-8">
      {shown.map((group) => (
        <div key={group.id} className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold [&_svg]:size-4 [&_svg]:text-muted-foreground">
            {group.icon}
            {group.title}
          </h3>
          {group.entries.length ? (
            <ol className="space-y-5 border-l pl-5">
              {group.entries.map((entry, i) => (
                <li key={i} className="relative space-y-1">
                  <span
                    aria-hidden
                    className="absolute top-1.5 -left-[1.6875rem] size-2.5 rounded-full border-2 border-card bg-muted-foreground/60"
                  />
                  {entry.period ? <p className="text-xs text-muted-foreground">{entry.period}</p> : null}
                  <p className="font-medium break-words">
                    {entry.title}
                    {entry.organization ? (
                      <span className="font-normal text-muted-foreground"> · {entry.organization}</span>
                    ) : null}
                  </p>
                  {group.kinds.length > 1 ? (
                    <p className="text-xs text-muted-foreground">{EXPERIENCE_KIND_LABEL[entry.kind]}</p>
                  ) : null}
                  {entry.description ? (
                    <p className="text-sm whitespace-pre-line break-words">{entry.description}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : null}
          {group.id === "credentials" && certificates ? <div className="space-y-2">{certificates}</div> : null}
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        Shown as the developer entered it; NextNode doesn&apos;t verify it.
      </p>
    </div>
  );
}
