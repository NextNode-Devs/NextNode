import { execFileSync } from "node:child_process";

import { createClerkClient } from "@clerk/nextjs/server";
import { clerk } from "@clerk/testing/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";

import { isConsoleProblem } from "./console";

/**
 * The notification bell and its settings on real data (NN-19, A3 #177): a push
 * over the socket, the count after a reload, opening one with the keyboard, and
 * settings the server applies. Needs the Clerk development keys (skips without).
 */
const hasClerk = Boolean(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
const API = "http://127.0.0.1:8100";

const clerkApi = () => createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

/** Runs Python against the e2e backend's database; pushes reach its sockets through Redis. */
function django(code: string): string {
  return execFileSync("uv", ["run", "python", "manage.py", "shell", "-c", code], {
    cwd: "../backend",
    encoding: "utf8",
    env: { ...process.env, DJANGO_SETTINGS_MODULE: "config.settings" },
  }).trim();
}

type Sent = { category: string; kind: string; title: string; body: string; link: string };

/** What every backend feature does to notify someone: the same use case, stored then pushed. */
function notify(clerkUserId: string, sent: Sent) {
  const args = [sent.category, sent.kind, sent.title, sent.body, sent.link].map((value) => JSON.stringify(value));
  django(
    [
      "from nextnode.application.ports import Notification, NotificationCategory",
      "from nextnode.infrastructure.container import get_container",
      "from nextnode.infrastructure.persistence.models import AccountModel",
      `account = AccountModel.objects.get(clerk_user_id="${clerkUserId}")`,
      `get_container().notifications.send(Notification(account.id, NotificationCategory(${args[0]}), ${args.slice(1).join(", ")}))`,
    ].join("\n"),
  );
}

type Person = { page: Page; userId: string; problems: string[]; openSockets: Set<unknown> };

async function signedIn(browser: Browser, name: string, body: object): Promise<Person> {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}+clerk_test@example.com`;
  const user = await clerkApi().users.createUser({ emailAddress: [email], firstName: name, skipPasswordRequirement: true });
  const page = await (await browser.newContext()).newPage();
  const problems: string[] = [];
  page.on("console", (m) => {
    if (isConsoleProblem(m)) problems.push(m.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  const openSockets = new Set<unknown>();
  page.on("websocket", (socket) => {
    if (!socket.url().includes(":8100/")) return;
    openSockets.add(socket);
    socket.on("close", () => openSockets.delete(socket));
  });
  await page.goto("/");
  await clerk.signIn({ page, emailAddress: email });
  const status = await page.evaluate(
    async ({ api, payload }) => {
      const token = await (window as unknown as { Clerk: { session: { getToken(): Promise<string> } } }).Clerk.session.getToken();
      const response = await fetch(`${api}/api/onboarding/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      return response.status;
    },
    { api: API, payload: body },
  );
  expect(status).toBe(201);
  return { page, userId: user.id, problems, openSockets };
}

const bell = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test.describe("Notifications", () => {
  test.skip(!hasClerk, "Needs the Clerk development keys");
  let people: Person[] = [];

  test.afterEach(async () => {
    if (people.length === 0) return;
    for (const person of people) await person.page.context().close();
    const ids = people.map((p) => `"${p.userId}"`).join(", ");
    django(
      [
        "from nextnode.infrastructure.persistence.models import AccountModel",
        `AccountModel.objects.filter(clerk_user_id__in=[${ids}]).delete()`,
      ].join("\n"),
    );
    for (const person of people) await clerkApi().users.deleteUser(person.userId);
    people = [];
  });

  test("a developer gets one live, opens it by keyboard, and turns a category off", async ({ browser }, info) => {
    test.setTimeout(180_000);
    const ada = await signedIn(browser, "Ada", {
      role: "developer",
      display_name: "Ada E2E",
      developer: { headline: "Full-stack developer", bio: "", github_username: null, skills: ["React"] },
    });
    people = [ada];
    const { page } = ada;

    // A page with its own live updates shares that socket with the bell.
    await page.goto("/dashboard");
    await expect(bell(page, "Notifications, none unread")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("status").filter({ hasText: "Live" })).toBeVisible({ timeout: 20_000 });
    expect(ada.openSockets.size).toBe(1);

    // A page without one gets the bell's, ready once the server has accepted its token.
    const authenticated = page.waitForEvent("websocket", (socket) => socket.url().includes(":8100/")).then((socket) =>
      socket.waitForEvent("framereceived", (frame) => String(frame.payload).includes("auth.ok")),
    );
    ada.openSockets.clear(); // a full page load drops the old page's socket without a close event
    await page.goto("/developers");
    await authenticated;
    await expect(bell(page, "Notifications, none unread")).toBeVisible({ timeout: 20_000 });
    expect(ada.openSockets.size).toBe(1);

    notify(ada.userId, {
      category: "team",
      kind: "invite_link_used",
      title: "Linus joined your team",
      body: "Linus joined through your invite link.",
      link: "/conversations",
    });
    await expect(bell(page, "Notifications, 1 unread")).toBeVisible();
    await expect(page.getByText("Linus joined your team")).toBeVisible(); // the toast
    notify(ada.userId, { category: "projects", kind: "from_the_future", title: "raw_title", body: "Something new.", link: "/dashboard" });
    await expect(bell(page, "Notifications, 2 unread")).toBeVisible();

    await page.reload();
    await expect(bell(page, "Notifications, 2 unread")).toBeVisible({ timeout: 20_000 });
    await bell(page, "Notifications, 2 unread").focus();
    await page.keyboard.press("Enter");
    const dropdown = page.getByRole("dialog", { name: "Notifications" });
    await expect(dropdown.getByRole("listitem")).toHaveCount(2);
    await expect(dropdown.getByRole("listitem").first()).toContainText("Project update");
    await noSidewaysScroll(page);
    await page.screenshot({ path: info.outputPath("bell.png") });
    await page.keyboard.press("Escape");
    await expect(dropdown).toBeHidden();
    await expect(bell(page, "Notifications, 2 unread")).toBeFocused();

    // Opening one follows its link, and the next page's bell already counts it as read.
    await page.keyboard.press("Enter");
    await dropdown.getByRole("link", { name: /Linus joined your team/ }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/conversations$/, { timeout: 20_000 });
    await expect(bell(page, "Notifications, 1 unread")).toBeVisible({ timeout: 20_000 });
    await bell(page, "Notifications, 1 unread").click();
    await page.getByRole("button", { name: "Mark all as read" }).click();
    await expect(bell(page, "Notifications, none unread")).toBeVisible();

    // Settings are kept, and the server applies the in-app choice.
    await page.getByRole("link", { name: "Notification settings" }).click();
    await expect(page).toHaveURL(/\/settings\/notifications$/, { timeout: 20_000 });
    await expect(page.getByText("NextNode doesn't send emails yet.")).toBeVisible();
    await noSidewaysScroll(page);
    const team = page.getByRole("switch", { name: "Team: In the app" });
    await team.focus();
    await page.keyboard.press("Space");
    await page.getByRole("button", { name: "Save settings" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Settings saved.")).toBeVisible();
    await page.reload();
    await expect(team).not.toBeChecked();
    await page.screenshot({ path: info.outputPath("settings.png"), fullPage: true });

    notify(ada.userId, { category: "team", kind: "member_left", title: "Muted", body: "Muted.", link: "/dashboard" });
    await page.reload();
    await expect(bell(page, "Notifications, none unread")).toBeVisible({ timeout: 20_000 });

    expect(ada.problems).toEqual([]);
  });

  test("a client reads plain words", async ({ browser }) => {
    test.setTimeout(120_000);
    const grace = await signedIn(browser, "Grace", {
      role: "client",
      display_name: "Grace E2E",
      client: { company_name: "Acme", industry: "Retail" },
    });
    people = [grace];
    const { page } = grace;
    notify(grace.userId, {
      category: "team",
      kind: "repo_admin_changed",
      title: "New repository admin",
      body: "Ada now manages the repository for Clinic booking app.",
      link: "/dashboard",
    });
    await page.goto("/settings/notifications");
    await bell(page, "Notifications, 1 unread").click({ timeout: 20_000 });
    const dropdown = page.getByRole("dialog", { name: "Notifications" });
    await expect(dropdown.getByRole("link", { name: /Someone new looks after your code link/ })).toBeVisible();
    await expect(page.getByText(/repository/i)).toHaveCount(0);
    expect(grace.problems).toEqual([]);
  });
});
