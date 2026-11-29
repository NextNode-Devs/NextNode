import type { ApiResult, BrowserApi } from "@/shared/api/browser-client";

import type { AuditEntry, RepoAccessState, RepositoryPage } from "../model/repository";

const base = (projectId: string | number) => `/api/projects/${projectId}/repository`;

export const getRepository = (api: BrowserApi, projectId: string | number): Promise<ApiResult<RepositoryPage>> =>
  api.get(`${base(projectId)}/`);

export const getInstallUrl = (api: BrowserApi, projectId: string | number): Promise<ApiResult<{ url: string }>> =>
  api.get(`${base(projectId)}/install-url/`);

export const completeInstall = (
  api: BrowserApi,
  installationId: number,
  state: string,
): Promise<ApiResult<{ project_id: number }>> =>
  api.post("/api/github/installations/", { installation_id: installationId, state });

export const createRepository = (api: BrowserApi, projectId: string | number, name: string, isPrivate = true) =>
  api.post<RepositoryPage>(`${base(projectId)}/`, { name, private: isPrivate });

export const connectRepository = (api: BrowserApi, projectId: string | number, fullName: string) =>
  api.post<RepositoryPage>(`${base(projectId)}/`, { full_name: fullName });

export const acceptNda = (api: BrowserApi, projectId: string | number) =>
  api.post<RepositoryPage>(`${base(projectId)}/nda/`);

/** Ask for (or re-send) the viewer's GitHub invitation. */
export const joinRepository = (api: BrowserApi, projectId: string | number) =>
  api.post<{ result: RepoAccessState; page: RepositoryPage }>(`${base(projectId)}/join/`);

export const syncAccess = (api: BrowserApi, projectId: string | number) =>
  api.post<{ changes: string[] }>(`${base(projectId)}/sync/`);

export const getAuditLog = (api: BrowserApi, projectId: string | number) =>
  api.get<AuditEntry[]>(`${base(projectId)}/audit/`);

export const setRepoAdmin = (api: BrowserApi, projectId: string | number, accountId: number, confirm: string) =>
  api.put<RepositoryPage>(`${base(projectId)}/admin/`, { account_id: accountId, confirm });

export const transferRepository = (api: BrowserApi, projectId: string | number, newOwner: string, confirm: string) =>
  api.post<RepositoryPage>(`${base(projectId)}/transfer/`, { new_owner: newOwner, confirm });
