import { execFileSync } from "node:child_process";

import { createClerkClient } from "@clerk/nextjs/server";
import { clerk } from "@clerk/testing/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";

import { isConsoleProblem } from "./console";

/**
 * NN-44 (#187) Client stars, through the UI at every width: a client stars a
 * developer's project and removes the star; the developer sees the count only;
 * the search card shows it. Needs the Clerk development keys. `E2E_SHOTS=1`
 * also saves screenshots to test-results/.
 */
const hasClerk = Boolean(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
const API = "http://127.0.0.1:8100";
const clerkApi = () => createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const nextYear = `${new Date().getFullYear() + 1}-06-01`;

function django(code: string): string {
  return execFileSync("uv", ["run", "python", "manage.py", "shell", "-c", code], {
    cwd: "../backend",
    encoding: "utf8",
    env: { ...process.env, DJANGO_SETTINGS_MODULE: "config.settings" },
  }).trim();
}

type Person = { page: Page; userId: string; problems: string[] };

/** Calls the API as the signed-in person. */
async function call(page: Page, method: string, path: string, body?: object): Promise<{ status: number; data: unknown }> {
  return page.evaluate(
    async ({ api, method, path, body }) => {
      const clerkWindow = window as unknown as { Clerk: { session: { getToken(): Promise<string> } } };
      const token = await clerkWindow.Clerk.session.getToken();
      const response = await fetch(`${api}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await response.json().catch(() => ({}));
      return { status: response.status, data: json.data };
    },
    { api: API, method, path, body },
  );
}

async function signedInPerson(browser: Browser, name: string, body: object): Promise<Person> {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}+clerk_test@example.com`;
  const user = await clerkApi().users.createUser({ emailAddress: [email], firstName: name, skipPasswordRequirement: true });
  const page = await (await browser.newContext()).newPage();
  const problems: string[] = [];
  page.on("console", (m) => {
    if (isConsoleProblem(m)) problems.push(m.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto("/");
  await clerk.signIn({ page, emailAddress: email });
  await page.waitForFunction(() => Boolean((window as unknown as { Clerk?: { session?: unknown } }).Clerk?.session));
  expect((await call(page, "POST", "/api/onboarding/", body)).status).toBe(201);
  return { page, userId: user.id, problems };
}

/** The account menu mounts only after hydration (app-header), so once it shows, buttons respond. */
async function hydrated(page: Page) {
  await expect(page.getByRole("button", { name: "Open user menu" })).toBeVisible({ timeout: 20_000 });
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function shot(page: Page, name: string) {
  if (!process.env.E2E_SHOTS) return;
  await page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });
}

test.describe("Client stars", () => {
  test.skip(!hasClerk, "Needs the Clerk development keys");
  let people: Person[] = [];

  test.afterEach(async () => {
    if (people.length === 0) return;
    for (const person of people) await person.page.context().close();
    const ids = people.map((p) => `"${p.userId}"`).join(", ");
    django(
      [
        "from nextnode.infrastructure.persistence.models import *",
        `accounts = AccountModel.objects.filter(clerk_user_id__in=[${ids}])`,
        "projects = ProjectModel.objects.filter(owner__in=accounts)",
        "TeamMembershipModel.objects.filter(team__project__in=projects).delete()",
        "TeamModel.objects.filter(project__in=projects).delete()",
        "projects.delete()",
        "accounts.delete()",
      ].join("\n"),
    );
    for (const person of people) await clerkApi().users.deleteUser(person.userId);
    people = [];
  });

  test("a client stars a developer project; the developer sees the count only", async ({ browser }, testInfo) => {
    test.setTimeout(240_000);
    const phone = testInfo.project.name === "mobile";
    const ada = await signedInPerson(browser, "Ada", {
      role: "developer",
      display_name: "Ada E2E",
      developer: { headline: "Full-stack developer", bio: "", github_username: null, skills: ["Go"] },
    });
    people.push(ada);
    const grace = await signedInPerson(browser, "Grace", {
      role: "client",
      display_name: "Grace E2E",
      client: { company_name: "Acme", industry: "Retail" },
    });
    people.push(grace);
    const title = `Deploy CLI ${Date.now().toString(36)}`;
    const idea = await call(ada.page, "POST", "/api/project-ideas/", {
      title,
      description: "A command-line tool that deploys a web app to any VPS with one command.",
      tech_stack: ["Go"],
      target_delivery_date: nextYear,
    });
    expect(idea.status).toBe(201);
    const projectId = (idea.data as { id: number }).id;

    // The client: no stars yet, then stars it.
    const page = grace.page;
    await page.goto(`/projects/${projectId}`);
    await hydrated(page);
    const star = page.getByRole("button", { name: /^Star/ });
    const line = page.getByRole("status").filter({ hasText: /client stars|Starred by/ });
    await expect(star).toHaveAttribute("aria-pressed", "false");
    await expect(star).toHaveAccessibleDescription("No client stars yet");
    if (phone) await expect(star).toContainText("· 0");
    else await expect(line).toHaveText("No client stars yet");
    const before = await star.boundingBox();
    await star.click();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await expect(star).toContainText("Starred");
    await expect(star).toHaveAccessibleDescription("Starred by you");
    if (phone) await expect(star).toContainText("· 1");
    else await expect(line).toHaveText("Starred by you");
    const after = await star.boundingBox();
    expect(after?.width).toBe(before?.width); // Star/Starred never shifts what sits beside it
    if (phone) expect(after?.height ?? 0).toBeGreaterThanOrEqual(44);
    await noSidewaysScroll(page);
    await shot(page, "client-starred");

    // It persists across a reload.
    await page.reload();
    await hydrated(page);
    await expect(page.getByRole("button", { name: /^Starred/ })).toHaveAttribute("aria-pressed", "true");

    // The search card shows the count.
    await page.goto("/projects?kind=developer");
    const card = page.locator("[data-slot='card']").filter({ hasText: title });
    await expect(card.getByText("1 client star", { exact: true })).toBeVisible({ timeout: 20_000 });
    await noSidewaysScroll(page);
    await shot(page, "search-card");

    // The developer: the count after "Proposed by", and no button.
    await ada.page.goto(`/projects/${projectId}`);
    await hydrated(ada.page);
    await expect(ada.page.getByText("Starred by 1 client", { exact: true })).toBeVisible();
    await expect(ada.page.getByRole("button", { name: /^Star/ })).toHaveCount(0);
    await shot(ada.page, "developer-view");

    // The client removes the star.
    await page.goto(`/projects/${projectId}`);
    await hydrated(page);
    await page.getByRole("button", { name: /^Starred/ }).click();
    await expect(page.getByRole("button", { name: /^Star/ })).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("button", { name: /^Star/ })).toHaveAccessibleDescription("No client stars yet");
    await ada.page.reload();
    await expect(ada.page.getByText("No client stars yet", { exact: true })).toBeVisible();
    expect(grace.problems).toEqual([]);
    expect(ada.problems).toEqual([]);
  });
});
