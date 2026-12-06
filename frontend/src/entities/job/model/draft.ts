import type { ApiError } from "@/shared/api/types";

import { JOB_LIMITS, oneMonthAfter } from "./job";

/** The "Post a job" form. Dates are `yyyy-mm-dd`, the `<input type="date">` format. */
export type JobDraft = {
  title: string;
  description: string;
  skills: string[];
  start_date: string;
  due_date: string;
};

export const EMPTY_JOB_DRAFT: JobDraft = { title: "", description: "", skills: [], start_date: "", due_date: "" };

export type JobFieldErrors = Partial<Record<keyof JobDraft, string>>;

const FIELDS: (keyof JobDraft)[] = ["title", "description", "skills", "start_date", "due_date"];
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * The same rules as the API, so a mistake shows at once: every field is
 * required, no date before `today` (Toronto's date), and the due date at most
 * one calendar month after the start. The API checks them all again.
 */
export function validateJobDraft(draft: JobDraft, today: string): JobFieldErrors {
  const errors: JobFieldErrors = {};
  const title = draft.title.trim();
  if (!title) errors.title = "Enter a title.";
  else if (title.length > JOB_LIMITS.title) errors.title = `Use at most ${JOB_LIMITS.title} characters.`;
  const description = draft.description.trim();
  if (!description) errors.description = "Describe the job.";
  else if (description.length > JOB_LIMITS.description) {
    errors.description = `Use at most ${JOB_LIMITS.description} characters.`;
  }
  if (!draft.skills.length) errors.skills = "Add at least one skill.";
  if (!isDay(draft.start_date)) errors.start_date = "Choose a start date.";
  else if (draft.start_date < today) errors.start_date = "The start date can't be in the past.";
  if (!isDay(draft.due_date)) errors.due_date = "Choose a due date.";
  else if (draft.due_date < today) errors.due_date = "The due date can't be in the past.";
  else if (isDay(draft.start_date) && draft.due_date < draft.start_date) {
    errors.due_date = "The due date can't be before the start date.";
  } else if (isDay(draft.start_date) && draft.due_date > oneMonthAfter(draft.start_date)) {
    errors.due_date = `A job lasts at most one month: the latest due date is ${oneMonthAfter(draft.start_date)}.`;
  }
  return errors;
}

/** The API's field errors (`{ title: ["…"] }`), first message per field, for the fields this form has. */
export function jobFieldErrors(error: ApiError): JobFieldErrors {
  const errors: JobFieldErrors = {};
  for (const field of FIELDS) {
    const message = error.fields?.[field]?.[0];
    if (message) errors[field] = message;
  }
  return errors;
}
