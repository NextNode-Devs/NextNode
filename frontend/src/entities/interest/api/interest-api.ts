import type { ApiResult, BrowserApi } from "@/shared/api/browser-client";

import type { InterestPanel, InterestRequest } from "../model/interest";

type ApiGetter = { get<T>(path: string): Promise<ApiResult<T>> };

export function getInterestPanel(api: ApiGetter, projectId: number): Promise<ApiResult<InterestPanel>> {
  return api.get<InterestPanel>(`/api/projects/${projectId}/interest/`);
}

export function getInterest(api: ApiGetter, interestId: number): Promise<ApiResult<InterestRequest>> {
  return api.get<InterestRequest>(`/api/interest/${interestId}/`);
}

/** A client writes to someone on a developer project's team. */
export function sendInterest(
  api: BrowserApi,
  projectId: number,
  developerAccountId: number,
  message: string,
): Promise<ApiResult<InterestRequest>> {
  return api.post<InterestRequest>(`/api/projects/${projectId}/interest/`, {
    developer_account_id: developerAccountId,
    message,
  });
}

export const acceptInterest = (api: BrowserApi, id: number) =>
  api.post<InterestRequest>(`/api/interest/${id}/accept/`);

export const declineInterest = (api: BrowserApi, id: number) =>
  api.post<InterestRequest>(`/api/interest/${id}/decline/`);

/** A developer who isn't the Team Lead brings the Lead into the conversation. */
export const requestTeamLead = (api: BrowserApi, id: number) =>
  api.post<InterestRequest>(`/api/interest/${id}/request-lead/`);

/** Only the Team Lead: offers the project to the client at the agreed price. */
export function handOverProject(
  api: BrowserApi,
  projectId: number,
  interestId: number,
  priceCents: number,
): Promise<ApiResult<InterestRequest>> {
  return api.post<InterestRequest>(`/api/projects/${projectId}/handover/`, {
    interest_id: interestId,
    price_cents: priceCents,
  });
}

export const acceptHandover = (api: BrowserApi, handoverId: number) =>
  api.post<InterestRequest>(`/api/handovers/${handoverId}/accept/`);

export const declineHandover = (api: BrowserApi, handoverId: number) =>
  api.post<InterestRequest>(`/api/handovers/${handoverId}/decline/`);

export const withdrawHandover = (api: BrowserApi, handoverId: number) =>
  api.post<InterestRequest>(`/api/handovers/${handoverId}/withdraw/`);
