import type { ApiResult, BrowserApi } from "@/shared/api/browser-client";

import type { FeatureBoard, FeatureChange, ProposeFeatureChangeBody } from "../model/feature-change";

export function getFeatureBoard(api: BrowserApi, projectId: number): Promise<ApiResult<FeatureBoard>> {
  return api.get<FeatureBoard>(`/api/projects/${projectId}/feature-changes/`);
}

export function proposeFeatureChange(
  api: BrowserApi,
  projectId: number,
  body: ProposeFeatureChangeBody,
): Promise<ApiResult<FeatureChange>> {
  return api.post<FeatureChange>(`/api/projects/${projectId}/feature-changes/`, body);
}

/** The viewer opened the card: it stops being "New" for them only. */
export function openFeatureChange(api: BrowserApi, changeId: number): Promise<ApiResult<FeatureChange>> {
  return api.post<FeatureChange>(`/api/feature-changes/${changeId}/open/`);
}

export function acceptFeatureChange(api: BrowserApi, changeId: number): Promise<ApiResult<FeatureChange>> {
  return api.post<FeatureChange>(`/api/feature-changes/${changeId}/accept/`);
}

export function declineFeatureChange(
  api: BrowserApi,
  changeId: number,
  reason: string,
): Promise<ApiResult<FeatureChange>> {
  return api.post<FeatureChange>(`/api/feature-changes/${changeId}/decline/`, { reason });
}
