/**
 * Jobs (NN-52, #195): small tasks clients post and one developer takes.
 * Mirrors `/api/jobs/…`. "Expired" is worked out by the API from the date:
 * an open job past its due date.
 */

export type JobStatus = "open" | "taken" | "submitted" | "approved" | "expired";

export type JobPerson = { account_id: number; display_name: string };

export type JobSkill = { key: string; label: string };

/** The developer's code: one ZIP. Sent only to the job's client and its developer. */
export type JobSubmission = { filename: string; size_bytes: number; note: string; submitted_at: string | null };

/** What the caller may do. Drives the buttons only; the API re-checks every action. */
export type JobViewer = {
  is_owner: boolean;
  is_taker: boolean;
  can_take: boolean;
  can_submit: boolean;
  can_approve: boolean;
};

export type Job = {
  id: number;
  title: string;
  description: string;
  skills: JobSkill[];
  /** `yyyy-mm-dd`. */
  start_date: string;
  /** `yyyy-mm-dd`: at most one calendar month after the start. */
  due_date: string;
  status: JobStatus;
  client: JobPerson;
  taken_by: JobPerson | null;
  created_at: string | null;
  taken_at: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  submission: JobSubmission | null;
  viewer: JobViewer;
};

/** The backend's limits, mirrored so the form catches mistakes first. The API stays the authority. */
export const JOB_LIMITS = {
  title: 100,
  description: 2000,
  note: 1000,
  /** The same limit as requirement documents. */
  fileBytes: 10 * 1024 * 1024,
} as const;

export const jobHref = (id: number) => `/jobs/${id}`;

/**
 * The status in words, never colour alone. Clients read the Phase 3 glossary
 * (B7): a submission "Waiting for your check" instead of "Submitted".
 */
export function jobStatusLabel(status: JobStatus, forClient: boolean): string {
  switch (status) {
    case "open":
      return "Open";
    case "taken":
      return forClient ? "A developer is working on it" : "Taken";
    case "submitted":
      return forClient ? "Waiting for your check" : "Submitted";
    case "approved":
      return "Approved";
    case "expired":
      return "Expired";
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

/** `yyyy-mm-dd` one calendar month later, like the API: Jan 31 → Feb 28 (29 in a leap year). */
export function oneMonthAfter(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const lastDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  return `${nextYear}-${pad(nextMonth)}-${pad(Math.min(date, lastDay))}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
