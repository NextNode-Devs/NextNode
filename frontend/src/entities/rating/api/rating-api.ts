import type { ApiResult } from "@/shared/api/types";

import type { RatingSummary, TeamLeadReference } from "../model/rating";

type ApiGetter = { get<T>(path: string): Promise<ApiResult<T>> };

/** A developer's rating from clients and from Team Leads. Any signed-in user. */
export function getRatingSummary(api: ApiGetter, accountId: number): Promise<ApiResult<RatingSummary>> {
  return api.get<RatingSummary>(`/api/developers/${accountId}/ratings/`);
}

/** What Team Leads wrote about the developer after a completed project. Any signed-in user. */
export function getReferences(api: ApiGetter, accountId: number): Promise<ApiResult<TeamLeadReference[]>> {
  return api.get<TeamLeadReference[]>(`/api/developers/${accountId}/references/`);
}
