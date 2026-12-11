"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";

import { EXPERIENCE_KIND_LABEL, PORTFOLIO_LIMITS, type ExperienceKind } from "@/entities/developer";
import { FormField } from "@/shared/ui/molecules/form-field";
import { Button } from "@/shared/ui/shadcn/button";
import { Input } from "@/shared/ui/shadcn/input";
import { Textarea } from "@/shared/ui/shadcn/textarea";

import type { ExperienceDraft, FieldErrors } from "../model/draft";

type Field = keyof Omit<ExperienceDraft, "key">;

type Props = {
  entries: ExperienceDraft[];
  errors: FieldErrors;
  onChange: (index: number, field: Field, value: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
};

const KINDS = Object.keys(EXPERIENCE_KIND_LABEL) as ExperienceKind[];

/** Jobs, schools, certifications and achievements, in the order they should be shown. */
export function ExperienceFields({ entries, errors, onChange, onAdd, onRemove }: Props) {
  const full = entries.length >= PORTFOLIO_LIMITS.experience;
  return (
    <div className="space-y-4">
      {entries.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          Nothing added yet. Add a job, a school, a certification or an achievement.
        </p>
      ) : (
        <ol className="space-y-4">
          {entries.map((entry, index) => {
            const base = `experience-${index}`;
            const path = `experience.${index}`;
            const name = entry.title.trim() || `Entry ${index + 1}`;
            return (
              <li key={entry.key} className="space-y-4 rounded-lg border p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-medium">Entry {index + 1}</h3>
                  <Button type="button" variant="ghost" size="sm" onClick={() => onRemove(index)}>
                    <Trash2Icon aria-hidden /> Remove <span className="sr-only">{name}</span>
                  </Button>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField id={`${base}-kind`} label="Kind" required error={errors[`${path}.kind`]}>
                    {(aria) => (
                      <select
                        {...aria}
                        value={entry.kind}
                        onChange={(event) => onChange(index, "kind", event.target.value)}
                        className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        {KINDS.map((kind) => (
                          <option key={kind} value={kind}>
                            {EXPERIENCE_KIND_LABEL[kind]}
                          </option>
                        ))}
                      </select>
                    )}
                  </FormField>
                  <FormField
                    id={`${base}-period`}
                    label="Dates"
                    hint="As you'd write them, e.g. “2022 - Present” or “May 2024”."
                    error={errors[`${path}.period`]}
                  >
                    {(aria) => (
                      <Input
                        {...aria}
                        value={entry.period}
                        maxLength={PORTFOLIO_LIMITS.experiencePeriod}
                        onChange={(event) => onChange(index, "period", event.target.value)}
                      />
                    )}
                  </FormField>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id={`${base}-title`}
                    label="Title"
                    required
                    hint="A job title, degree, certificate or award."
                    error={errors[`${path}.title`]}
                  >
                    {(aria) => (
                      <Input
                        {...aria}
                        required
                        value={entry.title}
                        maxLength={PORTFOLIO_LIMITS.experienceTitle}
                        onChange={(event) => onChange(index, "title", event.target.value)}
                      />
                    )}
                  </FormField>
                  <FormField
                    id={`${base}-organization`}
                    label="Organization"
                    hint="Employer, school or issuer."
                    error={errors[`${path}.organization`]}
                  >
                    {(aria) => (
                      <Input
                        {...aria}
                        value={entry.organization}
                        maxLength={PORTFOLIO_LIMITS.experienceOrganization}
                        onChange={(event) => onChange(index, "organization", event.target.value)}
                      />
                    )}
                  </FormField>
                </div>

                <FormField
                  id={`${base}-description`}
                  label="Description"
                  hint={`Up to ${PORTFOLIO_LIMITS.experienceDescription} characters.`}
                  error={errors[`${path}.description`]}
                >
                  {(aria) => (
                    <Textarea
                      {...aria}
                      rows={3}
                      value={entry.description}
                      maxLength={PORTFOLIO_LIMITS.experienceDescription}
                      onChange={(event) => onChange(index, "description", event.target.value)}
                    />
                  )}
                </FormField>
              </li>
            );
          })}
        </ol>
      )}
      {errors.experience ? <p className="text-sm text-destructive">{errors.experience}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" onClick={onAdd} disabled={full}>
          <PlusIcon aria-hidden /> Add an entry
        </Button>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {full
            ? `That's the most you can add (${PORTFOLIO_LIMITS.experience}). Remove one to add another.`
            : `${entries.length} of ${PORTFOLIO_LIMITS.experience} entries.`}
        </p>
      </div>
    </div>
  );
}
