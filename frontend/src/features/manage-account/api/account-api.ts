import type { ApiResult, BrowserApi } from "@/shared/api/browser-client";

import type { AccountLifecycle } from "../model/account-lifecycle";

const ACCOUNT = "/api/me/account/";

export function getAccountLifecycle(api: BrowserApi): Promise<ApiResult<AccountLifecycle>> {
  return api.get<AccountLifecycle>(ACCOUNT);
}

export function deactivateAccount(api: BrowserApi): Promise<ApiResult<AccountLifecycle>> {
  return api.post<AccountLifecycle>(`${ACCOUNT}deactivate/`);
}

export function activateAccount(api: BrowserApi): Promise<ApiResult<AccountLifecycle>> {
  return api.post<AccountLifecycle>(`${ACCOUNT}activate/`);
}

/** Deletes the account and its Clerk sign-in. */
export function deleteAccount(api: BrowserApi): Promise<ApiResult<{ status: "deleted" }>> {
  return api.delete<{ status: "deleted" }>(ACCOUNT);
}
