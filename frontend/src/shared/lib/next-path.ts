/**
 * The page a signed-out visitor asked for, carried through sign-up and
 * onboarding so they land back on it (NN-48, #191). Only paths inside this app
 * are accepted, so a crafted link can never send someone to another site.
 */

const AUTH_PAGES = ["/sign-in", "/sign-up", "/onboarding"];

export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 1000) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  const path = value.split(/[?#]/)[0];
  if (AUTH_PAGES.some((page) => path === page || path.startsWith(`${page}/`))) return null;
  return value;
}

/** Sign-up first, then the role choice, then back to ``next``. */
export function signUpUrl(next: string): string {
  const onboarding = `/onboarding?next=${encodeURIComponent(next)}`;
  return `/sign-up?redirect_url=${encodeURIComponent(onboarding)}`;
}
