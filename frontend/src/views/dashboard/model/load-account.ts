import { redirect } from "next/navigation";

import { getViewer, routeFor, type Account } from "@/entities/viewer";

export type LoadedAccount = { ok: true; account: Account } | { ok: false; message: string };

/**
 * The signed-in account for a dashboard page. Sends a visitor to sign-in (and
 * back to `path` afterwards) and a new user to onboarding. `getViewer` is
 * cached per request, so the layout and the page share one call.
 */
export async function loadAccount(path: string): Promise<LoadedAccount> {
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in") redirect(`/sign-in?redirect_url=${encodeURIComponent(path)}`);
  if (route.kind === "onboarding") redirect("/onboarding");
  if (route.kind === "error") return { ok: false, message: route.message };
  return { ok: true, account: route.viewer.account };
}
