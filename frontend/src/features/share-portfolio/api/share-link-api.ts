import type { ApiResult, BrowserApi } from "@/shared/api/browser-client";

import type { ShareLink } from "../model/share-link";

/** Always the signed-in developer's own link: the API takes no account id, so nobody can touch another's. */
const MINE = "/api/developers/me/portfolio/share/";

export function getShareLink(api: BrowserApi): Promise<ApiResult<ShareLink>> {
  return api.get<ShareLink>(MINE);
}

/** A new link. Any earlier link stops working at once. */
export function createShareLink(api: BrowserApi): Promise<ApiResult<ShareLink>> {
  return api.post<ShareLink>(MINE);
}

/** Turns the link off. Answers `{ token: null, created_at: null }`. */
export function revokeShareLink(api: BrowserApi): Promise<ApiResult<ShareLink>> {
  return api.delete<ShareLink>(MINE);
}
