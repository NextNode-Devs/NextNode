import { execFileSync } from "node:child_process";

import { createClerkClient } from "@clerk/nextjs/server";
import { clerk } from "@clerk/testing/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";

import { isConsoleProblem } from "./console";
import { guideAlreadySeen } from "./guide";
import { REAL_STRIPE, sendWebhook } from "./stripe";

/**
 * The dashboard's "Everything in one place" on real data (NN-32 #88, A5 #179):
 * the client, the Team Lead and a developer who left the team each see their
 * own role, progress, attention items and conversations, updated live. The
 * client never sees the team chat. Needs the Clerk development keys.
 */
const hasClerk = Boolean(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
const API = "http://127.0.0.1:8100";
const TITLE = "Clinic booking app";
const clerkApi = () => createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

function django(code: string): string {
  const output = execFileSync("uv", ["run", "python", "manage.py", "shell", "-c", code], {
    cwd: "../backend",
    encoding: "utf8",
    env: { ...process.env, DJANGO_SETTINGS_MODULE: "config.settings" },
  }).trim();
  // The shell may print a banner first; the answer is the last line.
  return output.split("\n").pop() ?? "";
}

type Person = { page: Page; userId: string; problems: string[] };

async function callApi(page: Page, method: string, path: string, body?: object) {
  await page.waitForFunction(() => Boolean((window as unknown as { Clerk?: { session?: unknown } }).Clerk?.session));
  return page.evaluate(
    async ({ api, method, path, body }) => {
      const clerkWindow = window as unknown as { Clerk: { session: { getToken(): Promise<string> } } };
      const token = await clerkWindow.Clerk.session.getToken();
      const response = await fetch(`${api}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, body: await response.json().catch(() => null) };
    },
    { api: API, method, path, body },
  );
}

async function signedInPerson(browser: Browser, name: string, body: object): Promise<Person> {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}+clerk_test@example.com`;
  const user = await clerkApi().users.createUser({
    emailAddress: [email],
    firstName: name,
    skipPasswordRequirement: true,
  });
  const page = await (await browser.newContext()).newPage();
  const problems: string[] = [];
  page.on("console", (m) => {
    if (isConsoleProblem(m)) problems.push(m.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await guideAlreadySeen(page);
  await page.goto("/");
  await clerk.signIn({ page, emailAddress: email });
  expect((await callApi(page, "POST", "/api/onboarding/", body)).status).toBe(201);
  return { page, userId: user.id, problems };
}

const developer = (name: string) => ({
  role: "developer",
  display_name: name,
  developer: { headline: "Full-stack developer", bio: "", github_username: null, skills: ["React"] },
});
const client = (name: string) => ({
  role: "client",
  display_name: name,
  client: { company_name: "Acme", industry: "Retail" },
});
const isoDay = (daysFromNow: number) => new Date(Date.now() + daysFromNow * 86_400_000).toISOString().slice(0, 10);


const overview = (page: Page) => page.getByRole("region", { name: "Everything in one place" });
const row = (page: Page) =>
  overview(page).getByRole("list", { name: "Your projects" }).getByRole("listitem").filter({ hasText: TITLE });

async function fitsEveryWidth(page: Page) {
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    // Shots for a person to look at, only when asked for.
    if (process.env.E2E_SHOTS) {
      await overview(page).screenshot({ path: `test-results/overview-${await page.locator("h1").innerText()}-${width}.png` });
    }
  }
}

test.describe("Dashboard overview", () => {
  test.skip(!hasClerk, "Needs the Clerk development keys");
  let people: Person[] = [];

  test.afterEach(async () => {
    if (people.length === 0) return;
    for (const person of people) await person.page.context().close();
    const ids = people.map((p) => `"${p.userId}"`).join(", ");
    django(
      [
        "from django.db.models import Q",
        "from nextnode.infrastructure.persistence.milestone_models import MilestoneModel, MilestoneReviewModel",
        "from nextnode.infrastructure.persistence.models import *",
        `accounts = AccountModel.objects.filter(Q(clerk_user_id__in=[${ids}]) | Q(clerk_user_id__startswith="e2e-seat-${people[0].userId}-"))`,
        "projects = ProjectModel.objects.filter(owner__in=accounts)",
        "ReceiptModel.objects.filter(payment__project_id__in=projects.values('id')).delete()",
        "PaymentModel.objects.filter(project_id__in=projects.values('id')).delete()",
        "MilestoneReviewModel.objects.filter(milestone__offer__project__in=projects).delete()",
        "MilestoneModel.objects.filter(offer__project__in=projects).delete()",
        "OfferModel.objects.filter(project__in=projects).delete()",
        "LeadCandidacyModel.objects.filter(Q(client__in=accounts) | Q(developer__in=accounts)).delete()",
        "ConversationModel.objects.filter(participants__account__in=accounts).delete()",
        "TeamMembershipModel.objects.filter(team__project__in=projects).delete()",
        "TeamModel.objects.filter(project__in=projects).delete()",
        "projects.delete()",
        "accounts.delete()",
        "print('ok')",
      ].join("\n"),
    );
    for (const person of people) await clerkApi().users.deleteUser(person.userId);
    people = [];
  });

  test("client, Team Lead and a former member each see their own, live", async ({ browser }, testInfo) => {
    test.skip(REAL_STRIPE, "Plays Stripe's webhook itself");
    test.skip(testInfo.project.name !== "desktop", "One many-browser run is enough; widths are checked inside");
    test.setTimeout(300_000);
    const grace = await signedInPerson(browser, "Grace", client("Grace E2E"));
    const ada = await signedInPerson(browser, "Ada", developer("Ada E2E"));
    const mary = await signedInPerson(browser, "Mary", developer("Mary E2E"));
    people = [grace, ada, mary];

    // --- Nothing yet: each list says so ---
    await grace.page.goto("/dashboard");
    await expect(overview(grace.page).getByText(/No projects yet/)).toBeVisible({ timeout: 20_000 });
    await expect(overview(grace.page).getByText(/No conversations yet/)).toBeVisible();
    await expect(overview(grace.page).getByText("Nothing needs your attention right now.")).toBeVisible();
    await expect(overview(grace.page).getByText("Prototype")).toHaveCount(0);

    // --- A brief with a hired Lead and a full team (those journeys are #3's to #5's); Mary was on it and left ---
    const created = await callApi(grace.page, "POST", "/api/projects/", {
      title: TITLE,
      description: "Online booking for a small clinic, with reminders.",
      tech_stack: ["React"],
      target_delivery_date: isoDay(200),
      proposed_budget_cents: 300_000,
    });
    expect(created.status).toBe(201);
    const projectId: number = created.body.data.id;
    const applied = await callApi(ada.page, "POST", `/api/projects/${projectId}/lead-applications/`, { note: "" });
    expect((await callApi(grace.page, "POST", `/api/lead-candidacies/${applied.body.data.id}/hire/`)).status).toBe(200);
    expect((await callApi(ada.page, "PUT", `/api/projects/${projectId}/team/size/`, { size: 5 })).status).toBe(200);
    django(
      [
        "from django.utils import timezone",
        "from nextnode.infrastructure.persistence.models import AccountModel, TeamMembershipModel, TeamModel",
        `team = TeamModel.objects.get(project_id=${projectId})`,
        `mary = AccountModel.objects.get(clerk_user_id="${mary.userId}")`,
        `seats = [AccountModel.objects.create(clerk_user_id=f"e2e-seat-${grace.userId}-{n}", role="developer", display_name=f"Seat {n} E2E") for n in range(4)]`,
        "made = [TeamMembershipModel.objects.create(team=team, account=a, role='member') for a in seats]",
        "left = TeamMembershipModel.objects.create(team=team, account=mary, role='member', status='left', ended_at=timezone.now(), ended_by=mary)",
        "print('ok')",
      ].join("\n"),
    );
    expect((await callApi(ada.page, "POST", `/api/projects/${projectId}/close-proposal/`)).status).toBe(200);

    // --- The offer needs the client's answer (the server sends no live event for offers) ---
    await grace.page.reload();
    await expect(row(grace.page).getByText("Client", { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(row(grace.page).getByRole("progressbar")).toHaveCount(0);
    await expect(row(grace.page)).toContainText("Your Team Lead is getting the team and your offer ready.");
    const offer = await callApi(ada.page, "POST", `/api/projects/${projectId}/offers/`, {
      summary: "Three milestones: designs, booking flow and launch.",
      total_cents: 300_000,
      start_date: isoDay(7),
      delivery_date: isoDay(100),
      milestones: [
        { title: "Designs", amount_cents: 100_000, due_date: isoDay(30) },
        { title: "Booking flow", amount_cents: 100_000, due_date: isoDay(60) },
        { title: "Launch", amount_cents: 100_000, due_date: isoDay(90) },
      ],
    });
    expect(offer.status, JSON.stringify(offer.body)).toBe(201);
    const attention = overview(grace.page).getByRole("list", { name: "Needs attention" });
    await grace.page.reload();
    await expect(attention.getByRole("link", { name: `Review the offer: ${TITLE}` })).toBeVisible({ timeout: 20_000 });

    await expect(row(grace.page)).toContainText("Read the Team Lead's offer.");

    // --- Accepted and paid: progress appears ---
    const accepted = await callApi(grace.page, "POST", `/api/offers/${offer.body.data.offers[0].id}/accept/`, {
      deposit_release_milestone: 1,
    });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    await grace.page.reload();
    await expect(row(grace.page).getByRole("link", { name: `Pay the deposit: ${TITLE}` })).toBeVisible({ timeout: 20_000 });
    await expect(row(grace.page)).toContainText("Paid: CAD 0.00 of CAD 3,000.00 total");
    expect((await callApi(grace.page, "POST", `/api/projects/${projectId}/deposit/checkout/`)).status).toBeLessThan(300);
    const [paymentId, sessionId, amount] = django(
      [
        "from nextnode.infrastructure.persistence.models import PaymentModel",
        `p = PaymentModel.objects.get(project_id=${projectId})`,
        "print(p.id, p.checkout_session_id, p.amount_cents)",
      ].join("\n"),
    ).split(" ");
    const paid = { paymentId, sessionId, amountCents: Number(amount), type: "checkout.session.completed" as const };
    expect(await sendWebhook({ ...paid, eventId: `evt_dashboard_${projectId}` })).toBe(200);

    await grace.page.reload();
    const bar = row(grace.page).getByRole("progressbar", { name: `Progress on ${TITLE}` });
    await expect(bar).toHaveAttribute("aria-valuetext", "0 of 3 milestones done", { timeout: 20_000 });
    await expect(row(grace.page)).toContainText("Next: Designs (milestone 1)");
    await expect(row(grace.page)).toContainText(/Paid: CAD [1-9][\d,.]* of CAD 3,000\.00 total/);

    // --- The Lead submits milestone 1: the client's open dashboard says so without a reload ---
    await expect(grace.page.getByRole("status").filter({ hasText: "Live" })).toBeVisible({ timeout: 20_000 });
    const board = await callApi(ada.page, "GET", `/api/projects/${projectId}/milestones/reviews/`);
    const first = board.body.data.milestones[0].id;
    expect((await callApi(ada.page, "POST", `/api/milestones/${first}/submit/`, { note: "Designs ready." })).status).toBe(200);
    await expect(row(grace.page)).toContainText("Waiting for your check.", { timeout: 20_000 });
    await expect(row(grace.page)).toContainText("Check the finished milestone.");
    await fitsEveryWidth(grace.page);
    await row(grace.page).getByRole("link", { name: `Check the milestone: ${TITLE}` }).press("Enter");
    await expect(grace.page).toHaveURL(new RegExp(`/projects/${projectId}/milestones$`), { timeout: 20_000 });
    expect((await callApi(grace.page, "POST", `/api/milestones/${first}/approve/`, {})).status).toBe(200);
    await grace.page.goto("/dashboard");
    await expect(bar).toHaveAttribute("aria-valuetext", "1 of 3 milestones done", { timeout: 20_000 });

    // --- A message in the team chat: the Lead sees it, the client never does ---
    django(
      [
        "from nextnode.infrastructure.persistence.models import AccountModel, ConversationModel, MessageModel",
        `chat = ConversationModel.objects.get(subject_kind="project_workspace", subject_id="${projectId}")`,
        `author = AccountModel.objects.get(clerk_user_id="e2e-seat-${grace.userId}-0")`,
        "MessageModel.objects.create(conversation=chat, author=author, body='Stand-up at eleven.')",
        "print('ok')",
      ].join("\n"),
    );
    await ada.page.goto("/dashboard");
    await expect(row(ada.page).getByText("Team Lead", { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(row(ada.page).getByText("What to do next")).toHaveCount(0);
    const teamTab = overview(ada.page).getByRole("tab", { name: "Team chats, 1 unread" });
    await expect(teamTab).toBeVisible();
    await fitsEveryWidth(ada.page);
    const read = ada.page.waitForResponse((r) => /\/conversations\/[^/]+\/read\/$/.test(r.url()) && r.ok());
    await overview(ada.page).getByRole("tabpanel").getByRole("link", { name: /Stand-up at eleven/ }).click();
    await expect(ada.page).toHaveURL(/\/conversations\/[0-9a-f-]{36}$/, { timeout: 20_000 });
    await expect(ada.page.getByText("Stand-up at eleven.").filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
    await read;
    // Read there, so it isn't unread any more on the way back.
    await ada.page.goBack();
    await expect(overview(ada.page).getByRole("tab", { name: "Team chats, No unread messages" })).toBeVisible({ timeout: 20_000 });

    await grace.page.reload();
    await expect(overview(grace.page).getByRole("link", { name: /With Ada E2E/ })).toBeVisible({ timeout: 20_000 });
    await expect(overview(grace.page).getByText(/team chat|Stand-up/i)).toHaveCount(0);

    // --- Mary left: listed, with no way in ---
    await mary.page.goto("/dashboard");
    await expect(row(mary.page)).toContainText("You're no longer on this team", { timeout: 20_000 });
    await expect(row(mary.page).getByRole("link")).toHaveCount(0);
    await expect(row(mary.page).getByRole("progressbar")).toHaveCount(0);
    await fitsEveryWidth(mary.page);

    for (const person of people) expect(person.problems).toEqual([]);
  });
});
