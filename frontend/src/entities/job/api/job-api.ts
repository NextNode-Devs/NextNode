import type { BrowserApi } from "@/shared/api/browser-client";
import type { ApiResult } from "@/shared/api/types";

import type { JobDraft } from "../model/draft";
import type { Job } from "../model/job";

/** Any client that can GET: the browser client, or `authedServerApi` on the server. */
type ApiGetter = { get<T>(path: string): Promise<ApiResult<T>> };

/** Clients: the jobs they posted (expired ones included). Developers: the open feed. */
export function listJobs(api: ApiGetter): Promise<ApiResult<Job[]>> {
  return api.get<Job[]>("/api/jobs/");
}

/** The jobs the signed-in developer took. */
export function listTakenJobs(api: ApiGetter): Promise<ApiResult<Job[]>> {
  return api.get<Job[]>("/api/jobs/taken/");
}

export function getJob(api: ApiGetter, id: number): Promise<ApiResult<Job>> {
  return api.get<Job>(`/api/jobs/${id}/`);
}

export function postJob(api: BrowserApi, draft: JobDraft): Promise<ApiResult<Job>> {
  return api.post<Job>("/api/jobs/", { ...draft, title: draft.title.trim(), description: draft.description.trim() });
}

export function takeJob(api: BrowserApi, id: number): Promise<ApiResult<Job>> {
  return api.post<Job>(`/api/jobs/${id}/take/`);
}

/** One ZIP of the code, and an optional note for the client. */
export function submitJobWork(api: BrowserApi, id: number, file: File, note: string): Promise<ApiResult<Job>> {
  const form = new FormData();
  form.append("file", file);
  form.append("note", note);
  return api.postForm<Job>(`/api/jobs/${id}/submission/`, form);
}

export function approveJob(api: BrowserApi, id: number): Promise<ApiResult<Job>> {
  return api.post<Job>(`/api/jobs/${id}/approve/`);
}

/** The submitted ZIP, fetched with the session token (the job's client and developer only). */
export function downloadJobFiles(api: BrowserApi, id: number): Promise<ApiResult<Blob>> {
  return api.getBlob(`/api/jobs/${id}/submission/file/`);
}
