# NextNode

*Build as a squad. Ship real projects. Prove it in your portfolio.*

A collaborative freelance marketplace where developers form project-based
squads to build software for clients or for their own portfolios.
CPAN 314 · Group 1 · **Phase 3: Final Prototype** (6 December 2026).

## Stack

| Area | Technology (from the project proposal) |
| --- | --- |
| Frontend | Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui (Radix) |
| Frontend architecture | Feature-Sliced Design + Atomic Design |
| Backend | Django 6 · Django REST Framework · Clean Architecture |
| Database | PostgreSQL (Docker locally; AWS-hosted per the proposal) |
| Auth | Clerk (registration, Google sign-in, session tokens) |
| Payments | Stripe Checkout, **test mode only** (deposit, final payment, refunds; no funds held or paid out) |
| Code repositories | The NextNode GitHub App (client-owned repositories; optional locally) |
| Tooling | npm · uv · ESLint · Vitest · Playwright · Ruff · import-linter · pytest · Docker |

## Repository layout

```
NextNode/
├── frontend/            Next.js app (FSD layers under src/: app, views, widgets, shared …)
├── backend/             Django project: config/ + nextnode/{domain,application,infrastructure,presentation}
├── docs/
│   ├── backlog*.md      Backlogs for Phase 1, 2 and 3
│   ├── decisions/       Approved product and security decisions
│   ├── proposals/ci.md  How the GitHub Actions workflows work
│   └── spec/README.md   Source documents and the UML title correction
├── .github/workflows/   CI (ci.yml), branch-flow guard, staging gate (staging.yml)
├── docker-compose.yml   Local PostgreSQL and Redis
└── README-NN-*.md       Notes on individual features (NN-39, NN-47, NN-48, NN-52)
```

**How the two apps talk:** the browser loads pages from Next.js. Next.js server
components call the Django API at `API_BASE_URL` (`/api/...`), which answers
`{ "data": … }` or `{ "error": { "code", "message", "fields"? } }`.
Authenticated calls carry the Clerk session token as
`Authorization: Bearer <token>`; Django verifies it against Clerk's JWKS. CORS
allows only `FRONTEND_ORIGIN`.

## Prerequisites

| Tool | Version used | Notes |
| --- | --- | --- |
| Node.js | 22.13+ (or 24+) | npm 10+ |
| Python | 3.13 | installed automatically by uv if missing |
| uv | 0.12+ | https://docs.astral.sh/uv/ |
| Docker Desktop | with Compose v2 | runs PostgreSQL 17 |
| Git | any recent | |

## First-time setup

```bash
git clone https://github.com/NextNode-Devs/NextNode.git   # checks out develop (default branch)
cd NextNode

# 1. Database and Redis
docker compose up -d db redis        # PostgreSQL on :5432, Redis on :6379 (POSTGRES_PORT / REDIS_PORT to change)

# 2. Backend
cd backend
cp .env.example .env                 # then set DJANGO_SECRET_KEY to any long random string
uv sync                              # creates .venv and installs locked dependencies
uv run python manage.py migrate
cd ..

# 3. Frontend
cd frontend
cp .env.example .env.local           # add the Clerk development keys (docs/external-accounts.md)
npm ci
npx playwright install chromium      # only needed for end-to-end tests
cd ..
```

### Environment variables

Templates hold placeholders only; never commit `.env` or `.env.local`.

| File | Variable | Purpose |
| --- | --- | --- |
| `backend/.env` | `DJANGO_ENV` | `development`, `test` or `production` |
| | `DJANGO_DEBUG` | `true` locally; refused in production |
| | `DJANGO_SECRET_KEY` | Required. Production needs 50+ random characters |
| | `DJANGO_ALLOWED_HOSTS` | Comma-separated hostnames |
| | `FRONTEND_ORIGIN` | Browser origin(s) allowed by CORS/CSRF, e.g. `http://localhost:3000` |
| | `DATABASE_URL` | `postgres://nextnode:nextnode@localhost:5432/nextnode` locally |
| | `CLERK_ISSUER` | Clerk Frontend API URL. Empty = auth off (every token refused); required in production |
| | `CLERK_JWKS_URL`, `CLERK_AUTHORIZED_PARTIES` | Optional overrides |
| | `CLERK_SECRET_KEY` | Same value as the frontend's. Lets deleting an account delete its Clerk user (NN-48); empty = deleting is refused |
| | `REDIS_URL` | Channels layer for the authenticated socket. Default `redis://localhost:6379/0`; required in production |
| | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe **test mode** (`sk_test_…`, `whsec_…`); both or neither. Empty = payments off (webhook answers 503). Live keys are refused outside production |
| | `DEPOSIT_PERCENT` | Deposit as a % of the accepted offer total; default `20` |
| | `PRIVATE_MEDIA_ROOT` | Folder for private requirement documents (#3); default `backend/private_media`, git-ignored and served by nothing |
| | `UPLOAD_MAX_BYTES`, `UPLOAD_MAX_FILES_PER_PROJECT` | Document limits; default 10 MB and 10 files (confirmed) |
| `frontend/.env.local` | `API_BASE_URL` | Where the Next.js server reaches Django (server-only) |
| | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk development publishable key (`pk_test_…`, public by design). Empty = sign-in off |
| | `CLERK_SECRET_KEY` | Clerk secret key (`sk_test_…`). **Server-only**; required whenever the publishable key is set |
| | `NEXT_PUBLIC_API_BASE_URL` | Django as reached from the browser; default `http://localhost:8000` |
| | `NEXT_PUBLIC_WS_URL` | The authenticated socket; default `ws://localhost:8000/ws` |

Both apps validate configuration at startup and stop with a message naming the
missing or invalid variable.

### Stripe webhooks locally (test mode)

Only needed when working on payments (#7). Install the
[Stripe CLI](https://docs.stripe.com/stripe-cli), then:

```bash
stripe login                     # test mode
stripe listen --forward-to localhost:8000/api/payments/stripe/webhook/
# copy the printed whsec_… into STRIPE_WEBHOOK_SECRET in backend/.env, restart the backend
```

Payment status changes only when a signed webhook arrives; returning from
Checkout changes nothing. CI never uses Stripe keys: backend tests sign
payloads with a generated secret, and the e2e backend runs with
`STRIPE_FAKE_CHECKOUT` (checkout skips Stripe and the spec sends the signed
webhook itself; refused in production). To run the deposit e2e against real
Stripe Checkout in test mode instead:

```bash
stripe listen --forward-to localhost:8100/api/payments/stripe/webhook/   # the e2e backend's port
cd frontend && E2E_REAL_STRIPE=1 npx playwright test e2e/deposit.spec.ts --project=desktop
```

No real money moves, and NextNode holds no funds.

### GitHub repositories locally (the NextNode GitHub App, #199)

Each project's code lives in the **client's own GitHub account**. NextNode is a
GitHub App registered once in the `NextNode-Devs` organisation; a client
installs it on their account from the project's **Code and repository** page,
and NextNode only acts on the repositories they allow (the same model as
Vercel or CircleCI). NextNode never stores the code.

1. Register the app (once): `NextNode-Devs` → Settings → Developer settings →
   GitHub Apps → New. Setup URL `http://localhost:3001/github/setup` (redirect
   on update); Repository permissions: Administration, Contents and Workflows
   read and write; Pull requests, Checks, Commit statuses and Deployments
   read-only. Events: Pull request, Push, Check suite, Workflow run, Deployment
   status, Repository, Member, Installation target. Installable on any account.
2. Put the App ID, slug, webhook secret and the private key's path in
   `backend/.env` (see `.env.example`); keep the `.pem` in `backend/secrets/`,
   which git ignores.
3. GitHub can't reach `localhost`, so forward webhooks while testing:

   ```bash
   npx smee-client --url https://smee.io/<your channel> --target http://localhost:8000/api/github/webhook/
   ```

4. Run the daily check (re-syncs access, ends expired Jobs access, flags anyone
   with access who isn't on the team) once a day:

   ```bash
   cd backend && uv run python manage.py sync_github_access
   ```

New repositories come from the public template
[`NextNode-Devs/nextnode-project-template`](https://github.com/NextNode-Devs/nextnode-project-template)
(CI, pull-request template, CODEOWNERS, Dependabot; `main` protected).
Tests and CI use an in-memory GitHub (`GITHUB_FAKE=true`), never the network.

### Migrations

```bash
cd backend
uv run python manage.py makemigrations     # after changing models in nextnode/infrastructure/persistence
uv run python manage.py migrate
uv run python manage.py makemigrations --check --dry-run   # CI-style "nothing forgotten" check
```

## Running

Two terminals (with `docker compose up -d db redis` already running):

```bash
cd backend  && uv run uvicorn config.asgi:application --reload --port 8000   # http://localhost:8000/api/health/
cd frontend && npm run dev                              # http://localhost:3000
```

Sign up at `/sign-up` (email or Google), choose **Developer** or **Client**
once at `/onboarding`, and land on the role-aware `/dashboard`. The home page
also shows a live **Backend connection** card (API, database, Clerk
verification). A signed-out visitor who opens a secured page goes to
`/sign-up`, then `/onboarding`, then back to that page (NN-48). Without Clerk
keys, protected pages redirect there too, and it says sign-in isn't set up.
Clerk test users: an email containing `+clerk_test` signs in with code `424242`.

To run the frontend on another port (e.g. `npx next dev --port 3001` while 3000
is taken), add that origin to `FRONTEND_ORIGIN` in `backend/.env`
(comma-separated, e.g. `http://localhost:3000,http://localhost:3001`) and
restart the backend. Otherwise Django refuses the browser's requests and Clerk
tokens, and signed-in pages bounce between `/onboarding` and `/sign-in`. Only
one `next dev` can run per checkout.

**Windows:** stopping `uvicorn --reload` (closing the terminal, or killing it
from Task Manager) can leave its worker process running and still holding port
8000 with the old settings. If changes to `backend/.env` seem to have no effect,
or sign-in loops, run `Get-NetTCPConnection -LocalPort 8000 -State Listen` in
PowerShell, stop any leftover `python.exe` processes, and start the backend
again. Stopping it with Ctrl+C in its own terminal avoids this.

**Inactivity check (NN-39):** run `uv run python manage.py check_project_activity`
once a day (cron or Windows Task Scheduler), or keep it running with
`--every 3600`. `--as-of 2026-12-25T09:00:00+00:00` shows what a later date
would do. It asks the members of developer projects whose Team Lead has not
written in the project chat for 30 days, and closes those nobody answers for
within 7 days.

To see a socket event cross backend processes through Redis, run a second
backend with `--port 8001`, point a browser at it (`NEXT_PUBLIC_WS_URL`), and from the
first process run `uv run python manage.py send_realtime_test_event <account_id>`.

## Testing and checks

```bash
# frontend/
npm run lint          # ESLint incl. FSD layer boundaries and 500-line limit
npm run typecheck
npm test              # Vitest unit/component tests (on Windows, run from C:\…, not c:\…: see below)
npm run build
npm run test:e2e      # Playwright: builds and starts both apps on :3100/:8100

# backend/
uv run ruff format --check .
uv run ruff check .
uv run lint-imports                     # Clean Architecture contracts
uv run python scripts/check_max_lines.py
uv run python manage.py check
uv run pytest
```

**Vitest on Windows:** if every test file fails with "failed to find the
current suite" in `vitest.setup.ts`, the terminal is in a lowercase `c:\…`
path (VS Code often opens folders that way) and Vitest loads twice. Run it from
the uppercase path: `Set-Location "C:\Users\<you>\…\NextNode\frontend"; npx vitest run`.

GitHub Actions runs the same checks (plus dependency audits, a production
settings check and `docker compose config`) on PRs into `develop` and on
pushes to `develop`, as early feedback. Feature branches run through their PR,
once per change (Actions → CI → "Run workflow" checks a branch without a PR).
**`staging` is
where testing is completed:** `staging.yml` runs the full suite and reports
one `Staging gate` check. `main` is production and is not re-tested; it only
accepts `staging` commits that passed `Staging gate`. Details:
`docs/proposals/ci.md`. CI needs no real credentials.

## Branches and contributing

`feature/<issue>-<short-name>` → pull request into `develop` → `staging`
(testing) → `main` (production). Never push directly to `develop`, `staging` or `main`; a workflow
rejects PRs that skip a step. Each PR must pass CI and get a review.

## What is built

Phase 1 built the core workflow up to a started project (#1–#7). Phase 2 added
the features from Stakeholder Meeting 1, mostly as screens with sample data
marked "Prototype". Phase 3 gave those screens real backends and built the
features from Stakeholder Meeting 2 end to end. The final status, including
what still runs on sample data, is under [Final status](#final-status-phase-3).

Foundation: both apps with configuration validation, `GET /api/health/`,
Clerk token verification on protected endpoints (`GET /api/me/`), the JSON
error envelope, CORS, and the home page's Backend connection card.

Built by #1: Clerk sign-in/sign-up, accounts with a role chosen once,
onboarding, `GET /api/me/`, `GET /api/skills/`, the dashboard shell, the shared
deny-by-default access policy and the authenticated WebSocket on Redis.

Built by #2: developer portfolios (edit at `/developers/me/edit`, view at
`/developers/[id]`) and the developer directory at `/developers` (search, skill
and availability filters, all in the URL); clients have no portfolio and never
appear in it. Links are shown as entered; nothing is labelled "verified".

Built by #3: client project briefs (proposed budget, minimum CAD 1,500
enforced by the backend) and developer project ideas (the creator is the Team
Lead; no budget or payments), each with one team; project search at
`/projects` (kind, tech stack, "needs a Lead", "has open spots", all in the
URL), detail at `/projects/[id]` with the one applicable action ("Apply to
lead" from #4), editing by the owner while allowed, and "My projects" on the
dashboard. Clients upload private PDF/DOCX requirement documents (checked by
extension and file signature; 10 MB, 10 per project) that only the client, the
Team Lead and approved members can list or download, through links that expire
after 15 minutes and re-check access. Hire Lead (#4) now runs on real projects.

Built by #4: hiring conversations over the authenticated socket (live
messages, history, catch-up after a dropped connection, unread counts, read-only
once closed with the reason) and Hire Lead. A developer applies on a client
project's page; a client invites a developer from their portfolio ("Invite to
lead…", choosing one of their projects that still needs a Lead). Each opens a
conversation shown on the project's page: the client sees every candidate there
and picks whose chat to open; the developer sees their own. The client hires
inside the conversation; the other candidates' conversations close live with
the reason. The dashboard lists a client's applicants and a developer's
invitations and applications, each opening its chat; every conversation is also
under Conversations in the header.

Built by #5: Hire Devs and the team roster. The Team Lead sets the team size
(5–7 people, the Lead included) on the project page; developers apply to join
while spots are open (once per team), and the Lead accepts or rejects; the Lead
invites from a developer's portfolio ("Invite to my team…"), and only the
invited developer can accept. Each application or invitation opens a
conversation. A team never exceeds its size; when it fills, every other pending
application and invitation closes live with "The team is full". The project
page shows the team profile with portfolio links, members can read the
requirement documents, and a locked team refuses new members with "Recruitment
has closed". Works the same on a developer's own project, where the creator is
the Lead.

Built by #6: the project start gate, shown on the project's page to its client,
Team Lead and members as a checklist with whose turn it is
(`GET /api/projects/{id}/start/`). Once the team is full the Team Lead closes
the proposal (team `Locked`; applications and invitations stop). On a client
project the Lead then signs an offer: estimate, total in CAD (at least
CAD 1,500.00, refused by the backend otherwise) and dates, with the 20 % deposit
computed by the server and shown next to the client's proposed budget. The
client accepts (project `Assigned`) or declines with a reason, and the Lead
sends a revised version; every version and decision is kept unchanged, with
who and when. It is an in-app acknowledgement, not a legal contract. The
deposit (#7) is paid next; only its verified webhook starts the project
(team `Active`, project `InProgress`). A developer idea starts when its Lead
finalises the timeline, with no offer or payment. Starting opens one workspace
conversation for the Team Lead and members; the client is not in it.

Built by #7 and #26: the deposit, in Stripe test mode. Only the client of an
`Assigned` project sees "Pay deposit", with the amount the server computed
(`DEPOSIT_PERCENT`, 20 % of the accepted offer, in CAD). It opens Stripe
Checkout (`POST /api/projects/{id}/deposit/checkout/`); an open checkout is
reused and a second deposit is refused. The return page shows "Confirming
payment…" until Stripe's signed webhook (`POST /api/payments/stripe/webhook/`)
confirms it, then the team is `Active` and the project `In progress`. A
cancelled or failed payment charges nothing and can be retried. The payment
pages are the client's alone. No real money moves.

Built by NN-39 (#101): the Assistant Lead and inactivity on developer projects,
with a real backend. The Team Lead chooses one member as Assistant Lead (shown
on the roster with what they can and can't do). After 30 days without a message
from the Lead in the project chat, members are asked "Is this project still
active?" and the project leaves the open-projects feed; the first member to
confirm becomes Assistant Lead; no answer in 7 days closes the project
(`Closed`). The Lead or Assistant Lead can also close it. Also from NN-39: the
"New talent" tag on developer cards now means the account was created in the
past 15 days, worked out by the API. Details: `README-NN-39.md`.

Built by the NN-34 follow-up (#102): developers upload PDF certificates on
`/developers/me/edit` (10 MB each, 10 at most), which replace the resume link;
`/developers/[id]` lists them and opens each in a preview pop-up. The edit page
shows a profile completeness bar (six fields, in steps of 10 %). The resume
link is hidden but kept. API: `GET /api/developers/{id}/certificates/`,
`POST` and `DELETE /api/developers/me/certificates/`, and
`GET /api/developers/{id}/certificates/{cid}/file/`.

Built by NN-48 (#191): deactivate, activate and delete your account, from the
profile icon → Manage account → **Account status**, each after two
confirmations. Deactivated accounts are hidden and can't be contacted until
they sign in and activate again; deleted accounts lose their profile,
portfolio, certificates and Clerk sign-in, and kept records show "NextNode
User". Both wait while the person is on an unfinished client project.
Signed-out visitors go to sign-up, the role choice, then back to the page.
The backend needs `CLERK_SECRET_KEY` (the same key as `frontend/.env.local`)
to delete Clerk users. Details: `README-NN-48.md`.

### Final status (Phase 3)

Real end to end (screen, API and database):

- everything above, plus the dashboard with role badges, needs attention,
  unread tabs and the client's progress and "What to do next" (A5, NN-49), and
  notifications pushed live with settings per category (A3)
- **"Interested" and handover** (NN-43): a client messages the developers of a
  developer project; only its Team Lead hands it over, and it then goes
  through the offer and deposit with its team (NN-45)
- **client stars** on developer projects (NN-44); the **Features tab** for
  changes after signing, with a "New" badge (NN-46; any extra charge is
  Planned)
- **share portfolio** (NN-47): a revocable view-only link, one public,
  rate-limited endpoint (`README-NN-47.md`)
- **Jobs** (NN-52): clients post tasks of at most one month; a developer takes
  one, submits a ZIP and the client approves (paying for jobs is Planned;
  `README-NN-52.md`)
- the **"How NextNode works" guide** for first-time clients and plain client
  wording (NN-50)
- **code repositories** through the NextNode GitHub App (#199): client-owned
  repositories, team access in step with the team, an NDA first, CI and
  activity on the project page

Backend built and tested, but the screen still shows sample data (marked
"Prototype" or "Planned"; its buttons say the function is under
construction): offer milestones (A1), milestone review (A2), invitation links
(A4), match score and suggested developers (A6), final approval, archive and
shipped projects (A7), ratings and references (A8), junior spots (A9),
replacement and re-signing (A10), receipts and refunds (A11), meeting links
and the updates feed (NN-53), the confidential switch, and the time zone and
New talent filters. Connecting each screen to its API is the next step.

Not built: email alerts, presence (online/away), document previews, an admin
role, verified GitHub links, and hosting. CI is active; there is no deployment
target yet (`staging.yml` gates `staging` on CI; its deploy job is off).

## Product rules every contributor must know

- **Hire Lead** (client-funded projects): a client publishes a project; a
  developer applies to lead it, or the client invites one from their
  portfolio; each opens a hiring conversation; the client hires one Team Lead
  and the other candidates' conversations close.
- **Hire Devs** (client-funded and developer-created projects): the Team Lead
  opens developer spots; developers apply to join, or the Team Lead invites
  them; an application joins when the Team Lead accepts it, an invitation joins
  only when the invited developer accepts it.
- **Team size is 5–7 people in total, including the Team Lead.**
- **Team Lead is a per-project responsibility held by a Developer**, not an
  account type. Account roles are Developer and Client.
- **Developer-created projects** make their creator the Team Lead and have no
  payments.
- **Payments:** Stripe test mode for demonstration only. NextNode tracks payment
  status from verified webhooks; it does **not** hold funds in escrow, transfer
  money or pay developers. Screens that show holding or payouts say "Planned".

Details: `docs/decisions/phase-1-product-decisions.md` and
`docs/decisions/phase-2-product-decisions.md` (which also covers Phase 3).

## Known limitations

- Source documents (proposal, UML diagrams, Phase 1 brief) are not yet in
  `docs/spec/` — see `docs/spec/README.md`.
- `manage.py check --deploy` warns that HSTS preload is off; that is a
  deliberate opt-in once a production domain exists.
- Live chat and notifications need Redis (Docker Compose starts it). Design:
  `docs/proposals/realtime-messaging.md`.
- Several Phase 2 screens still show sample data although their backends are
  built; see [Final status](#final-status-phase-3).
- The app runs locally only: no hosting, HTTPS, email or daily backups yet.
- `.env.example` files hold placeholders only; the Clerk and Stripe test keys
  are never committed. Setting up the accounts: `docs/external-accounts.md`.
