import { clerk } from "@clerk/testing/playwright";
import { createClerkClient } from "@clerk/nextjs/server";
import { expect, test, type Page } from "@playwright/test";

import { isConsoleProblem } from "./console";
import { mainNav } from "./nav";

/**
 * #1 journeys. The signed-out redirect runs everywhere. Onboarding needs the
 * Clerk development keys (frontend/.env.local, or GitHub environment secrets
 * in CI) and skips without them. Never use production keys.
 */
const hasClerk = Boolean(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (isConsoleProblem(m)) problems.push(m.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  return problems;
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("a signed-out visitor opening a secured page goes to sign-up, then the role choice, then back (NN-48)", async ({
  page,
}) => {
  await page.goto("/projects?mine=1");
  await expect(page).toHaveURL(/\/sign-up/);
  const onboarding = new URL(new URL(page.url()).searchParams.get("redirect_url")!, page.url());
  expect(onboarding.pathname).toBe("/onboarding");
  expect(onboarding.searchParams.get("next")).toBe("/projects?mine=1");
  await expect(page.getByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
});

test.describe("onboarding", () => {
  test.skip(!hasClerk, "Needs the Clerk development keys");

  const clerkApi = () => createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  let userId: string | undefined;

  test.afterEach(async () => {
    if (userId) await clerkApi().users.deleteUser(userId);
    userId = undefined;
  });

  async function signInAsNewUser(page: Page, name: string) {
    const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}+clerk_test@example.com`;
    const user = await clerkApi().users.createUser({
      emailAddress: [email],
      firstName: name,
      skipPasswordRequirement: true,
    });
    userId = user.id;
    await page.goto("/");
    await clerk.signIn({ page, emailAddress: email });
  }

  test("a new developer chooses their role once and lands on the dashboard", async ({ page }) => {
    const problems = watchConsole(page);
    await signInAsNewUser(page, "Ada");
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/onboarding/);

    await page.getByRole("radio", { name: /I'm a developer/ }).check();
    await page.getByLabel(/Headline/).fill("Full-stack developer");
    await page.getByLabel(/GitHub username/).fill("ada-e2e");
    await page.getByLabel(/^Skills/).fill("React");
    await page.keyboard.press("Enter");
    await page.getByLabel(/^Skills/).fill("Django");
    await page.keyboard.press("Enter");
    await noHorizontalScroll(page);
    await page.getByRole("button", { name: "Create my account" }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome, Ada");
    await (await mainNav(page)).getByRole("link", { name: "Teams", exact: true }).click();
    await expect(page).toHaveURL(/\/teams/);
    await expect(page.getByRole("tab", { name: "Client projects" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("region", { name: "To lead a project" })).toContainText("No invitations or applications");
    await page.getByRole("tab", { name: "My projects" }).click();
    await expect(page).toHaveURL(/\/teams\?tab=mine/);
    await expect(page.getByRole("region", { name: "Ideas you proposed" })).toContainText("haven't proposed");
    await expect(page.getByRole("status").filter({ hasText: /Live|Connecting|Reconnecting/ })).toBeVisible();

    // Reloading, or opening onboarding again, never shows the form again.
    await page.goto("/onboarding");
    await expect(page).toHaveURL(/\/dashboard/);
    await noHorizontalScroll(page);
    expect(problems).toEqual([]);
  });

  test("a new client gets client sections, without invitations", async ({ page }) => {
    await signInAsNewUser(page, "Grace");
    await page.goto("/onboarding");
    await page.getByRole("radio", { name: /I'm a client/ }).check();

    // Validation is shown on the field before anything is saved.
    await page.getByRole("button", { name: "Create my account" }).click();
    await expect(page.getByLabel(/Company name/)).toHaveAttribute("aria-invalid", "true");

    await page.getByLabel(/Company name/).fill("Acme Ltd");
    await page.getByLabel(/Industry/).fill("Retail");
    await page.getByRole("button", { name: "Create my account" }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    // A brand-new client gets the "How NextNode works" guide first (NN-50).
    const guide = page.getByRole("dialog", { name: "Welcome to NextNode" });
    await expect(guide).toBeVisible({ timeout: 20_000 });
    await guide.getByRole("button", { name: "Skip guide" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const sidebar = await mainNav(page);
    await expect(sidebar.getByRole("link", { name: "Invitations" })).toHaveCount(0);
    await sidebar.getByRole("link", { name: "Teams", exact: true }).click();
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Your projects" })).toContainText("haven't posted a project");
    await expect(page.getByRole("region", { name: "Team Lead applicants" })).toBeVisible();
    // A client has no invitations page: the address leads back to the overview.
    await page.goto("/dashboard/invitations");
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
