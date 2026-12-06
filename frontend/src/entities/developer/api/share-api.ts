import type { ApiResult } from "@/shared/api/types";

import type { PublicPortfolio } from "../model/developer";
import type { ApiGetter } from "./developer-api";

/** The page anyone opens from a portfolio share link (NN-47). */
export const sharedPortfolioPath = (token: string) => `/share/portfolios/${encodeURIComponent(token)}`;

/**
 * The public, read-only portfolio behind a share link. Public on purpose: call
 * it with a client that sends no session token. Unknown, revoked and closed-account
 * links all answer `NOT_FOUND`; the endpoint is rate-limited per visitor.
 */
export function getSharedPortfolio(api: ApiGetter, token: string): Promise<ApiResult<PublicPortfolio>> {
  return api.get<PublicPortfolio>(`/api/share/portfolios/${encodeURIComponent(token)}/`);
}
