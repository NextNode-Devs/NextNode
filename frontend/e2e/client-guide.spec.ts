import { execFileSync } from "node:child_process";

import { createClerkClient } from "@clerk/nextjs/server";
import { clerk } from "@clerk/testing/playwright";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { isConsoleProblem } from "./console";
import { supportButton } from "./nav";

/**
 * NN-50 (#193) "How NextNode works", through the UI at every width: a new
 * client gets the guide once, walks it, reopens it, and reaches /guide from the
 * card and from Support; a developer never sees it. The card keeps one size on
 * every step. Needs the Clerk development keys. `E2E_SHOTS=1` also saves
 * screenshots to test-results/.
 */
const hasClerk = Boolean(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
const API = "http://127.0.0.1:8100";
const clerkApi = () => createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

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

/** The box once the opening animation has finished (two equal reads in a row). */
async function settledBox(locator: Locator) {
  let last = await locator.boundingBox();
  for (let i = 0; i < 30; i++) {
    await locator.page().waitForTimeout(100);
    const next = await locator.boundingBox();
    if (next && last && next.width === last.width && next.height === last.height && next.x === last.x) return next;
    last = next;
  }
  return last;
}

async function inside(inner: Locator, outer: Locator) {
  const a = await inner.boundingBox();
  const b = await outer.boundingBox();
  expect(a && b).toBeTruthy();
  if (!a || !b) return;
  expect(a.x).toBeGreaterThanOrEqual(b.x - 0.5);
  expect(a.y).toBeGreaterThanOrEqual(b.y - 0.5);
  expect(a.x + a.width).toBeLessThanOrEqual(b.x + b.width + 0.5);
  expect(a.y + a.height).toBeLessThanOrEqual(b.y + b.height + 0.5);
}

/** None of these boxes overlap each other (the drawings shrink as a whole instead of squashing). */
async function apart(items: Locator[]) {
  const boxes = await Promise.all(items.map((item) => item.boundingBox()));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      expect(a && b).toBeTruthy();
      if (!a || !b) continue;
      const overlap = a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;
      expect(overlap, `drawing parts ${i} and ${j} overlap`).toBe(false);
    }
  }
}

/**
 * Presses a guide button inside the page, then compares the drawing's scale in
 * the first painted frame with its scale a moment later: a new step's drawing
 * shows at its final size straight away, never resizing as it appears.
 */
async function stepWithoutResize(card: Locator, label: string) {
  const [first, later] = await card.evaluate(async (dialog, label) => {
    const button = [...dialog.querySelectorAll("button")].find(
      (b) => b.getAttribute("aria-label") === label || b.textContent?.trim() === label,
    );
    if (!button) throw new Error(`No guide button "${label}"`);
    const scale = () => {
      const drawing = dialog.querySelector<HTMLElement>(".bg-muted > [aria-hidden] div.shrink-0");
      return drawing ? getComputedStyle(drawing).transform : "missing";
    };
    button.click();
    await new Promise((done) => requestAnimationFrame(() => done(null)));
    const first = scale();
    await new Promise((done) => setTimeout(done, 700));
    return [first, scale()];
  }, label);
  expect(first).not.toBe("missing");
  expect(first, `the drawing resized after "${label}"`).toBe(later);
}

const PAY_POINTS = ["Deposit", "Milestone 1", "Milestone 2", "Milestone 3", "Final payment", "20% to start", "when you approve"];
const PLAN_PARTS = ["Designs and booking page", "Jan 15", "Accounts and reminders", "Feb 5", "Launch", "Mar 1"];

test.describe("Client guide", () => {
  test.skip(!hasClerk, "Needs the Clerk development keys");
  let people: Person[] = [];

  test.afterEach(async () => {
    if (people.length === 0) return;
    for (const person of people) await person.page.context().close();
    const ids = people.map((p) => `"${p.userId}"`).join(", ");
    django(
      [
        "from nextnode.infrastructure.persistence.models import *",
        `AccountModel.objects.filter(clerk_user_id__in=[${ids}]).delete()`,
      ].join("\n"),
    );
    for (const person of people) await clerkApi().users.deleteUser(person.userId);
    people = [];
  });

  test("a new client gets the guide once, walks it, and finds /guide again", async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    const phone = testInfo.project.name === "mobile";
    const grace = await signedInPerson(browser, "Grace", {
      role: "client",
      display_name: "Grace E2E",
      client: { company_name: "Acme", industry: "Retail" },
    });
    people.push(grace);
    const page = grace.page;

    // First visit, no projects: it opens by itself (and hides the page behind it from screen readers).
    await page.goto("/dashboard");
    const guide = page.getByRole("dialog", { name: "Welcome to NextNode" });
    await expect(guide).toBeVisible({ timeout: 20_000 });
    const card = page.getByRole("dialog");
    const panel = card.locator("div.bg-muted").first();
    const size = await settledBox(card);
    if (phone) {
      // The button sits on the role tag's line, not on a row of its own.
      const tag = await page.getByText("Client", { exact: true }).first().boundingBox();
      // Found by text: the open guide hides the page behind it from the accessibility tree.
      const button = await page.locator("button", { hasText: "How it works" }).boundingBox();
      expect(tag && button && Math.abs(tag.y + tag.height / 2 - (button.y + button.height / 2))).toBeLessThan(4);
    }
    // The welcome icons fit inside the grey box (stacked on phones).
    for (const label of ["Post your project", "You approve and pay"]) {
      await inside(card.getByText(label).locator("visible=true").first(), panel);
    }
    // The header's "Connecting" status is briefly wider than "Live" at 768 px (pre-existing), so wait for it to settle.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { timeout: 15_000 }).toBeLessThanOrEqual(0);
    // The card clips overflow, so check the footer buttons are fully inside it.
    for (const name of ["Skip guide", "Show me"]) await inside(card.getByRole("button", { name }), card);
    await shot(page, "guide-welcome");

    await card.getByRole("button", { name: "Show me" }).click();
    for (const title of ["Describe your project", "Pick a Team Lead", "Agree on the plan", "Pay in two steps"]) {
      await expect(page.getByRole("dialog", { name: title })).toBeVisible();
      const box = await settledBox(card);
      expect(box?.width).toBe(size?.width); // one size on every step
      expect(box?.height).toBe(size?.height);
      if (title === "Agree on the plan") await apart(PLAN_PARTS.map((t) => panel.getByText(t, { exact: true })));
      if (title === "Pay in two steps") {
        await apart(PAY_POINTS.map((t) => panel.getByText(t, { exact: true })));
        await expect(card.getByText("Planned", { exact: true })).toBeVisible();
        await shot(page, "guide-payments");
      }
      await stepWithoutResize(card, "Next");
    }
    await expect(page.getByRole("dialog", { name: /Another path: take on a developer's idea/ })).toBeVisible();
    await expect(card.getByText("Also on NextNode")).toBeVisible();
    if (phone) {
      // A short phone screen (browser bars showing): the drawings still don't overlap and the text keeps room.
      await page.setViewportSize({ width: 360, height: 600 });
      for (const [dot, parts] of [["Step 3 of 4: Agree on the plan", PLAN_PARTS], ["Step 4 of 4: Pay in two steps", PAY_POINTS]] as const) {
        await stepWithoutResize(card, dot);
        await apart(parts.map((t) => panel.getByText(t, { exact: true })));
        await inside(panel.getByText(parts[0], { exact: true }), panel);
      }
      const text = await card.locator("[aria-live=polite]").boundingBox();
      expect(text?.height).toBeGreaterThanOrEqual(200);
      await shot(page, "guide-small-phone");
      await page.setViewportSize({ width: 375, height: 812 });
      await card.getByRole("button", { name: /^Also on NextNode/ }).click();
    }
    await card.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // It doesn't open by itself again, but the header button reopens it.
    await page.reload();
    await hydrated(page);
    const reopen = page.getByRole("button", { name: phone ? "How it works" : "How NextNode works" });
    await expect(reopen).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await reopen.click();
    await expect(guide).toBeVisible();

    // "Prefer to read?" goes to the full page: four numbered steps and the optional path.
    await guide.getByRole("link", { name: "Prefer to read? See the full guide" }).click();
    await expect(page).toHaveURL(/\/guide$/);
    await expect(page.getByRole("heading", { level: 1, name: "How NextNode works" })).toBeVisible();
    await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(5);
    await expect(page.getByText("Deposit:")).toBeVisible();
    await expect(page.getByText("Terminology")).toHaveCount(0); // the page shows just the bubbles
    await expect(page.getByRole("main").getByRole("link", { name: "Post a brief" })).toBeVisible();
    await noSidewaysScroll(page);
    await shot(page, "guide-page");

    // Support on the dashboard has the link too, for clients; coming back, Support isn't still open.
    await page.getByRole("link", { name: "Back to the dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    for (const back of ["link", "history"] as const) {
      await (await supportButton(page)).click();
      const support = page.getByRole("dialog", { name: "Contact support" });
      await support.getByRole("link", { name: "How NextNode works" }).click();
      await expect(page).toHaveURL(/\/guide$/);
      if (back === "link") await page.getByRole("link", { name: "Back to the dashboard" }).click();
      else await page.goBack();
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByRole("heading", { level: 1, name: /Welcome/ })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    expect(grace.problems).toEqual([]);
  });

  test("a developer never gets the guide", async ({ browser }) => {
    test.setTimeout(120_000);
    const ada = await signedInPerson(browser, "Ada", {
      role: "developer",
      display_name: "Ada E2E",
      developer: { headline: "Full-stack developer", bio: "", github_username: null, skills: ["Go"] },
    });
    people.push(ada);
    const page = ada.page;
    await page.goto("/dashboard");
    await hydrated(page);
    await expect(page.getByRole("heading", { level: 1, name: /Welcome/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /How (NextNode|it) works/ })).toHaveCount(0);
    await (await supportButton(page)).click();
    const support = page.getByRole("dialog", { name: "Contact support" });
    await expect(support).toBeVisible();
    await expect(support.getByRole("link", { name: "How NextNode works" })).toHaveCount(0);
    expect(ada.problems).toEqual([]);
  });
});
