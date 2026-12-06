import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest } from "next/server";

import { isAuthConfigured } from "@/shared/config/env.public";
import { signUpUrl } from "@/shared/lib/next-path";

/**
 * Next.js 16 Proxy. It only redirects signed-out visitors away from protected
 * pages; who may do what is decided by the backend use cases, never here.
 *
 * NN-48 (#191): a signed-out visitor goes to sign-up, then the role choice
 * (onboarding), then back to the page they opened. Sign-up links to sign-in for
 * people who already have an account, and keeps the same way back. The API
 * itself keeps answering 401; it never redirects.
 */
const PROTECTED = [
  "/dashboard(.*)",
  "/guide(.*)", // NN-50: the client guide
  "/onboarding(.*)",
  "/projects(.*)",
  "/conversations(.*)",
  "/developers(.*)",
  "/jobs(.*)", // NN-52
  "/settings(.*)", // NN-48
  "/github(.*)", // #199: GitHub sends the client back here after installing the app
];
const isProtected = createRouteMatcher(PROTECTED);

/**
 * A browser page load or an App Router navigation, the same test Clerk's
 * `auth.protect()` uses. Anything else (a background prefetch, a fetch) gets a
 * plain 404 instead of a redirect, as `auth.protect()` gave before NN-48.
 */
function isPageRequest(request: NextRequest): boolean {
  const dest = request.headers.get("sec-fetch-dest");
  if (dest === "document" || dest === "iframe") return true;
  if (request.headers.get("accept")?.includes("text/html")) return true;
  return Boolean(request.headers.get("next-url")) && !request.headers.get("next-action");
}

function signUpRedirect(request: NextRequest): NextResponse {
  if (!isPageRequest(request)) return new NextResponse(null, { status: 404 });
  const page = request.nextUrl.clone();
  page.searchParams.delete("_rsc"); // Next.js's internal cache-buster, not part of the page
  return NextResponse.redirect(new URL(signUpUrl(page.pathname + page.search), request.url));
}

const withClerk = clerkMiddleware(
  async (auth, request) => {
    if (!isProtected(request)) return;
    const { userId } = await auth();
    if (!userId) return signUpRedirect(request);
  },
  { signInUrl: "/sign-in", signUpUrl: "/sign-up" },
);

/** Without Clerk keys nobody can be signed in, so protected pages always redirect. */
function withoutClerk(request: NextRequest): NextResponse {
  return isProtected(request) ? signUpRedirect(request) : NextResponse.next();
}

export default isAuthConfigured() ? withClerk : withoutClerk;

export const config = {
  matcher: [
    // Everything except Next internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
