"use client";

import { Loader2Icon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import {
  EMPTY_JOB_DRAFT,
  JOB_LIMITS,
  jobFieldErrors,
  jobHref,
  JobPaymentNote,
  oneMonthAfter,
  postJob,
  validateJobDraft,
  type JobDraft,
  type JobFieldErrors,
} from "@/entities/job";
import { SkillsInput } from "@/entities/skill";
import { useApiClient } from "@/shared/api/browser-client";
import { formatCalendarDate, todayIso } from "@/shared/lib/format-date";
import { toast } from "@/shared/lib/toast";
import { useHydrated } from "@/shared/lib/use-hydrated";
import { FormField } from "@/shared/ui/molecules/form-field";
import { Button } from "@/shared/ui/shadcn/button";
import { Input } from "@/shared/ui/shadcn/input";
import { Textarea } from "@/shared/ui/shadcn/textarea";

/** A client posts a job: what to do, the skills it needs, and a timeline of at most one month. */
export function PostJobForm() {
  const api = useApiClient();
  const router = useRouter();
  const hydrated = useHydrated();
  const banner = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<JobDraft>(EMPTY_JOB_DRAFT);
  const [errors, setErrors] = useState<JobFieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Toronto's date, read in the browser only, so the server and browser render the same form.
  const today = hydrated ? todayIso() : "";
  const latestDue = draft.start_date ? oneMonthAfter(draft.start_date) : undefined;

  const update = <K extends keyof JobDraft>(field: K, value: JobDraft[K]) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[field]; // the person is fixing it
      return next;
    });
  };

  const fail = (message: string, fields: JobFieldErrors) => {
    setErrors(fields);
    setFailure(message);
    requestAnimationFrame(() => banner.current?.focus());
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validateJobDraft(draft, today || todayIso());
    if (Object.keys(found).length) return fail("Check the highlighted fields.", found);
    setPending(true);
    setFailure(null);
    const result = await postJob(api, draft);
    if (!result.ok) {
      setPending(false);
      return fail(result.error.message, jobFieldErrors(result.error));
    }
    toast({ title: "Job posted", description: "Developers can see it and take it now.", tone: "success" });
    router.push(jobHref(result.data.id));
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="space-y-6">
      {failure ? (
        <div ref={banner} tabIndex={-1} role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 p-3 text-sm text-destructive outline-none">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <span className="font-medium">Your job wasn&apos;t posted.</span> {failure}
          </p>
        </div>
      ) : null}

      <FormField id="job-title" label="Title" required error={errors.title} hint="A few words, e.g. “Fix the checkout bug”.">
        {(aria) => (
          <Input {...aria} required maxLength={JOB_LIMITS.title} value={draft.title} onChange={(e) => update("title", e.target.value)} />
        )}
      </FormField>

      <FormField
        id="job-description"
        label="Description"
        required
        error={errors.description}
        hint="What should the developer do, and how will you know it's finished?"
      >
        {(aria) => (
          <Textarea
            {...aria}
            required
            rows={6}
            maxLength={JOB_LIMITS.description}
            value={draft.description}
            onChange={(e) => update("description", e.target.value)}
          />
        )}
      </FormField>

      <FormField id="job-skills" label="Skills required" required error={errors.skills} hint="Press Enter after each one.">
        {(aria) => <SkillsInput {...aria} value={draft.skills} onChange={(next) => update("skills", next)} placeholder="e.g. React" />}
      </FormField>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Proposed timeline</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="job-start" label="Start date" required error={errors.start_date} hint="Today or later.">
            {(aria) => (
              <Input {...aria} type="date" required min={today || undefined} value={draft.start_date} onChange={(e) => update("start_date", e.target.value)} />
            )}
          </FormField>
          <FormField
            id="job-due"
            label="Due date"
            required
            error={errors.due_date}
            hint={latestDue ? `At most one month after the start: by ${formatCalendarDate(latestDue)}.` : "At most one month after the start date."}
          >
            {(aria) => (
              <Input
                {...aria}
                type="date"
                required
                min={draft.start_date || today || undefined}
                max={latestDue}
                value={draft.due_date}
                onChange={(e) => update("due_date", e.target.value)}
              />
            )}
          </FormField>
        </div>
        <p className="text-xs text-muted-foreground">
          If no developer takes the job by its due date, it stops showing to developers and is marked Expired.
        </p>
      </fieldset>

      <JobPaymentNote />

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {pending ? "Posting…" : "Post job"}
        </Button>
        <Button asChild variant="outline">
          <Link href="/jobs">Cancel</Link>
        </Button>
      </div>
    </form>
  );
}
