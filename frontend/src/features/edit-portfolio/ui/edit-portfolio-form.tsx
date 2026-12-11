"use client";

import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";

import { PORTFOLIO_LIMITS, portfolioHref, type Portfolio, type PortfolioCertificate } from "@/entities/developer";
import { SkillsInput } from "@/entities/skill";
import { FormField } from "@/shared/ui/molecules/form-field";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/shadcn/alert";
import { Button } from "@/shared/ui/shadcn/button";
import { Input } from "@/shared/ui/shadcn/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/shadcn/tabs";
import { Textarea } from "@/shared/ui/shadcn/textarea";

import { savePortfolio, type SaveFailure } from "../api/save-portfolio";
import { completenessOf } from "../model/completeness";
import {
  draftFrom,
  type ExperienceDraft,
  type FieldErrors,
  type PortfolioDraft,
  type ProjectDraft,
} from "../model/draft";
import { validateDraft } from "../model/validate";
import { CertificateUploads } from "./certificate-uploads";
import { CompletenessBar } from "./completeness-bar";
import { ExperienceFields } from "./experience-fields";
import { GithubImport } from "./github-import";
import { ProjectFields } from "./project-fields";

type Props = {
  portfolio: Portfolio;
  /** The developer's uploaded certificates (NN-34). */
  certificates?: PortfolioCertificate[];
  /** The page's heading, shown just below the completeness bar. */
  heading?: ReactNode;
  /** Injected in tests; the real action saves through the API and opens the portfolio. */
  save?: (draft: PortfolioDraft) => Promise<SaveFailure>;
};

type LinkFieldProps = {
  id: "linkedin_url" | "website_url" | "resume_url";
  label: string;
  placeholder: string;
  hint?: string;
};

const TABS = [
  { id: "about", label: "About you", fields: ["headline", "location", "bio", "skills"] },
  { id: "projects", label: "Projects", fields: ["projects"] },
  { id: "experience", label: "Experience", fields: ["experience"] },
  { id: "links", label: "Links", fields: ["github_username", "linkedin_url", "website_url", "resume_url"] },
  { id: "certificates", label: "Certificates", fields: [] },
  { id: "availability", label: "Availability", fields: ["is_available"] },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** Which tab a field error belongs to (`projects.0.title` → Projects). */
function tabOf(field: string): TabId | undefined {
  const root = field.split(".")[0];
  return TABS.find((t) => (t.fields as readonly string[]).includes(root))?.id;
}

const errorCount = (errors: FieldErrors, tab: TabId) => Object.keys(errors).filter((f) => tabOf(f) === tab).length;

const CHECK_FIELDS = "Some details need attention. Check the highlighted fields.";

/** The owner's portfolio form. Errors show on each field, with a summary at the top. */
export function EditPortfolioForm({ portfolio, certificates: saved = [], heading, save = savePortfolio }: Props) {
  const [draft, setDraft] = useState(() => draftFrom(portfolio));
  const [certificates, setCertificates] = useState(saved);
  const completeness = useMemo(() => completenessOf(draft, certificates.length), [draft, certificates.length]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState<TabId>("about");
  const nextKey = useRef(0);
  const summary = useRef<HTMLDivElement>(null);

  const clear = (...fields: string[]) =>
    setErrors((current) => {
      if (!fields.some((field) => field in current)) return current;
      const next = { ...current };
      for (const field of fields) delete next[field];
      return next;
    });
  const update = <K extends keyof PortfolioDraft>(field: K, value: PortfolioDraft[K]) => {
    setDraft((current) => ({ ...current, [field]: value }));
    clear(field);
  };
  const updateProject = (index: number, field: keyof Omit<ProjectDraft, "key">, value: string) => {
    setDraft((current) => ({
      ...current,
      projects: current.projects.map((p, i) => (i === index ? { ...p, [field]: value } : p)),
    }));
    clear(`projects.${index}.${field}`);
  };
  const updateEntry = (index: number, field: keyof Omit<ExperienceDraft, "key">, value: string) => {
    setDraft((current) => ({
      ...current,
      experience: current.experience.map((e, i) => (i === index ? { ...e, [field]: value } : e)),
    }));
    clear(`experience.${index}.${field}`);
  };
  // Removing or adding a row renumbers the rows after it, so their old errors no longer line up.
  const clearRowErrors = (prefix: "projects" | "experience") =>
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([k]) => !k.startsWith(prefix))));
  const clearProjectErrors = () => clearRowErrors("projects");

  const fail = (message: string, fields: FieldErrors) => {
    setFailure(message);
    setErrors(fields);
    // Open the first tab with a problem, so the highlighted field is on screen.
    const first = TABS.find((t) => errorCount(fields, t.id) > 0);
    if (first) setTab(first.id);
    requestAnimationFrame(() => summary.current?.focus());
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const problems = validateDraft(draft);
    if (Object.keys(problems).length) return fail(CHECK_FIELDS, problems);
    setFailure(null);
    startTransition(async () => {
      const result = await save(draft); // on success it navigates to the saved portfolio
      if (result) fail(result.message, result.fields);
    });
  };

  const linkField = ({ id, label, placeholder, hint }: LinkFieldProps) => (
    // A function, not a component: a component declared here would remount the input on every keystroke.
    <FormField id={id} label={label} hint={hint} error={errors[id]}>
      {(aria) => (
        <Input
          {...aria}
          type="url"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={placeholder}
          maxLength={PORTFOLIO_LIMITS.url}
          value={draft[id]}
          onChange={(e) => update(id, e.target.value)}
        />
      )}
    </FormField>
  );

  return (
    // Full width: the heading, completeness and the section list on the left (they stay in view on
    // wide screens), the chosen section on the right.
    <Tabs
      value={tab}
      onValueChange={(value) => setTab(value as TabId)}
      className="grid items-start gap-8 lg:min-h-0 lg:flex-1 lg:grid-cols-[19rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:gap-12"
    >
      <div className="space-y-6 lg:sticky lg:top-0">
        {heading}
        <CompletenessBar completeness={completeness} />
        <TabsList
          className="h-auto! w-full justify-start overflow-x-auto lg:flex-col lg:items-stretch lg:overflow-visible"
          aria-label="Portfolio sections"
        >
          {TABS.map(({ id, label }) => {
            const count = errorCount(errors, id);
            return (
              <TabsTrigger key={id} value={id} className="h-auto! flex-none px-3 py-1.5 lg:justify-between">
                {label}
                {count ? (
                  <span className="rounded-full bg-destructive px-1.5 text-xs leading-5 text-white">
                    {count}
                    <span className="sr-only"> {count === 1 ? "problem" : "problems"}</span>
                  </span>
                ) : null}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </div>
      <form
        onSubmit={onSubmit}
        noValidate
        aria-busy={pending}
        className="flex min-w-0 flex-col gap-6 lg:h-full lg:min-h-0"
      >
        {/* On wide screens the chosen section scrolls here; the buttons below stay in view. */}
        <div className="space-y-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-3">
          {failure ? (
            <Alert ref={summary} tabIndex={-1} variant="destructive" role="alert" className="outline-none">
              <AlertTitle>Your portfolio wasn&apos;t saved</AlertTitle>
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          ) : null}

          <TabsContent value="about" forceMount className="data-[state=inactive]:hidden">
            <Section title="About you">
              <FormField
                id="headline"
                label="Headline"
                required
                hint="One line about what you do, e.g. “Full-stack developer, React and Django”."
                error={errors.headline}
              >
                {(aria) => (
                  <Input
                    {...aria}
                    required
                    maxLength={PORTFOLIO_LIMITS.headline}
                    value={draft.headline}
                    onChange={(e) => update("headline", e.target.value)}
                  />
                )}
              </FormField>
              <FormField
                id="location"
                label="Location"
                hint="City and country, e.g. “Toronto, Canada”. Shown on your portfolio."
                error={errors.location}
              >
                {(aria) => (
                  <Input
                    {...aria}
                    autoComplete="address-level2"
                    maxLength={PORTFOLIO_LIMITS.location}
                    value={draft.location}
                    onChange={(e) => update("location", e.target.value)}
                  />
                )}
              </FormField>
              <FormField
                id="bio"
                label="Bio"
                hint={`Your background, what you like to build and what you're good at. Leave a blank line between paragraphs. Up to ${PORTFOLIO_LIMITS.bio} characters.`}
                error={errors.bio}
              >
                {(aria) => (
                  <Textarea
                    {...aria}
                    rows={5}
                    maxLength={PORTFOLIO_LIMITS.bio}
                    value={draft.bio}
                    onChange={(e) => update("bio", e.target.value)}
                  />
                )}
              </FormField>
              <FormField id="skills" label="Skills" required hint="Type a skill and press Enter." error={errors.skills}>
                {(aria) => (
                  <SkillsInput {...aria} value={draft.skills} onChange={(skills) => update("skills", skills)} />
                )}
              </FormField>
            </Section>
          </TabsContent>
          <TabsContent value="projects" forceMount className="data-[state=inactive]:hidden">
            <Section title="Projects" description="Link the work you're proud of. Clients see these first.">
              <GithubImport />
              <ProjectFields
                projects={draft.projects}
                errors={errors}
                onChange={updateProject}
                onAdd={() => {
                  update("projects", [
                    ...draft.projects,
                    {
                      key: `new-${nextKey.current++}`,
                      title: "",
                      repository_url: "",
                      demo_url: "",
                      role: "",
                      description: "",
                    },
                  ]);
                  clearProjectErrors();
                }}
                onRemove={(index) => {
                  update(
                    "projects",
                    draft.projects.filter((_, i) => i !== index),
                  );
                  clearProjectErrors();
                }}
              />
            </Section>
          </TabsContent>
          <TabsContent value="experience" forceMount className="data-[state=inactive]:hidden">
            <Section
              title="Experience and education"
              description="Jobs, schooling, certifications and achievements, shown as you enter them. NextNode doesn't verify them."
            >
              <ExperienceFields
                entries={draft.experience}
                errors={errors}
                onChange={updateEntry}
                onAdd={() => {
                  update("experience", [
                    ...draft.experience,
                    {
                      key: `new-${nextKey.current++}`,
                      kind: "work",
                      title: "",
                      organization: "",
                      period: "",
                      description: "",
                    },
                  ]);
                  clearRowErrors("experience");
                }}
                onRemove={(index) => {
                  update(
                    "experience",
                    draft.experience.filter((_, i) => i !== index),
                  );
                  clearRowErrors("experience");
                }}
              />
            </Section>
          </TabsContent>
          <TabsContent value="links" forceMount className="data-[state=inactive]:hidden">
            <Section
              title="Links"
              description="Shown on your portfolio exactly as you enter them. NextNode doesn't check them."
            >
              <FormField id="github_username" label="GitHub username" error={errors.github_username}>
                {(aria) => (
                  <Input
                    {...aria}
                    maxLength={40}
                    autoCapitalize="none"
                    spellCheck={false}
                    value={draft.github_username}
                    onChange={(e) => update("github_username", e.target.value)}
                  />
                )}
              </FormField>
              {linkField({
                id: "linkedin_url",
                label: "LinkedIn profile",
                placeholder: "https://www.linkedin.com/in/your-name",
              })}
              {linkField({ id: "website_url", label: "Personal website", placeholder: "https://your-site.dev" })}
              {linkField({
                id: "resume_url",
                label: "Résumé link",
                placeholder: "https://example.com/your-resume.pdf",
                hint: "A link to your résumé. Signed-in clients and developers see it; it's never on your public share link.",
              })}
            </Section>
          </TabsContent>
          <TabsContent value="certificates" forceMount className="data-[state=inactive]:hidden">
            <Section
              title="Certificates"
              description="Upload certificates from your computer. They're shown on your portfolio as provided; NextNode doesn't verify them."
            >
              <CertificateUploads certificates={certificates} onChange={setCertificates} />
            </Section>
          </TabsContent>
          <TabsContent value="availability" forceMount className="data-[state=inactive]:hidden">
            <Section title="Availability">
              <div className="flex items-start gap-3">
                <input
                  id="is_available"
                  type="checkbox"
                  checked={draft.is_available}
                  onChange={(e) => update("is_available", e.target.checked)}
                  aria-describedby="is_available-hint"
                  className="mt-0.5 size-4 shrink-0 accent-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                />
                <div className="space-y-1">
                  <label htmlFor="is_available" className="text-sm font-medium">
                    Available for work
                  </label>
                  <p id="is_available-hint" className="text-xs text-muted-foreground">
                    Shows a badge on your portfolio, and clients filtering for available developers will find you.
                  </p>
                </div>
              </div>
            </Section>
          </TabsContent>
        </div>
        <div className="flex shrink-0 flex-col-reverse gap-3 border-t pt-4 sm:flex-row">
          <Button asChild variant="outline" size="lg">
            <Link href={portfolioHref(portfolio.account_id)}>Cancel</Link>
          </Button>
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            {pending ? "Saving…" : "Save portfolio"}
          </Button>
        </div>
      </form>
    </Tabs>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  const id = `section-${title.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <section className="space-y-5" aria-labelledby={id}>
      <div className="space-y-1">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}
