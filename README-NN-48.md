# NN-48 · Account deactivate and delete; signed-out visitors go to sign-up (#191)

Branch `feature/191-account-deactivate-delete`, from `develop`. Owner:
`jayparmarsectionA`. Cross-tester: `KaiNabea`. Rules:
`docs/decisions/phase-2-product-decisions.md` ("Decisions of 3 Dec 2026").
Builds on A0 (#174): `Account.status` and the lost-access reasons.

**Renamed:** A0's `paused` state is now `inactive`, and the reason
`account_paused` is now `account_inactive` (migration `0027`). Screens say
"Deactivate", "Activate" and "Deactivated".

## What it does

| Issue bullet | What was built |
| --- | --- |
| Settings → Account: pause and delete, confirm twice | Profile icon → **Manage account** → new **Account status** tab, with **Deactivate** (pumpkin `#FF8237`) above **Delete account** (red). Clerk's own Delete in the Security tab is hidden, so deleting always goes through NextNode. Each choice closes Clerk's window and opens two pop-ups: what will happen (Cancel / Deactivate or Delete), then "Are you sure…?" (Cancel / Deactivate account or Delete account). |
| Paused: hidden from directory, feed and suggestions; can't be messaged; resume any time | **Deactivating** signs you out to sign-in. You leave the directory, feed and suggestions; outsiders can't open your portfolio or projects. Nobody can invite you, apply to your projects, send you a request or start a conversation with you. One-to-one chats become read-only; team chats stay open. Teammates see your name labelled "Deactivated". Pending items stay pending. After signing in again: "Your account is deactivated. Do you want to activate your account?" Yes continues; No signs you out. |
| Delete permanently; deletes the Clerk user | **Deleting** removes the profile, portfolio (headline, bio, skills, project links, GitHub username, shipped projects), certificates (rows and files), notifications and the **Clerk user**, then signs you out to sign-up. Your team seats end (a spot opens) and everything still pending on you closes. |
| Keeps messages, payments, offers and agreement acceptances as "NextNode User" | The account row stays, renamed **"NextNode User"**, so every kept record shows that name. |
| A paused Team Lead never leaves a team stuck | **Client projects:** deactivating and deleting are **refused** while you're on an unfinished client project (the client with a hired Lead, or any seat), so A10 is never needed. **Developer projects:** if you lead one, NN-39's "Is this project still active?" check starts at once and the members are told. A10 and NN-39 are unchanged. |
| Signed-out visitors go to sign-up, role choice, back to the page; API keeps 401 | `src/proxy.ts` sends signed-out page loads to `/sign-up`, then `/onboarding?next=<page>`, then the page. Sign-up links to sign-in for existing accounts, keeping the way back. Background requests get 404, as with Clerk before. `/settings` is now protected too. |

There is no share link in the app yet, so there was nothing to remove.

## Behaviour details

- **Pop-ups close before sign-out.** Next.js 16 (`cacheComponents`) keeps a
  page's state when you leave it, so a confirmation left open would come back,
  still "Deactivating…", after the next sign-in. The flow is also tied to the
  signed-in user and dropped when that changes.
- **Activating reloads the page.** Lists and the live connection (the
  Online/Offline icon) that were refused while deactivated load fresh; the
  "Welcome back" message shows after the reload.
- **After deleting**, signing in with that email fails (the Clerk user is
  gone). Signing up with it again creates a new Clerk user and a new, empty
  NextNode account; the old records stay as "NextNode User" and aren't linked
  to it.


The backend deletes Clerk users with the Clerk **secret key**. Add the same
value you already have in `frontend/.env.local` to `backend/.env`:

```
CLERK_SECRET_KEY=sk_test_...
```

Without it, deleting an account is refused and nothing changes. Deactivating
works without it. Then apply the migration:

```bash
cd backend
uv run python manage.py migrate     # 0027_account_status_inactive
```

## API

| Method and path | Who | Does |
| --- | --- | --- |
| `GET /api/me/` | any signed-in user | now includes `account.status` (`active`, `inactive`, `deleted`); answers deactivated accounts too |
| `GET /api/me/account/` | active account | what deactivating or deleting would do: `blocked_by` (unfinished client projects), `led_developer_projects`, `teams`, `certificate_count`, `can_deactivate`, `can_delete` |
| `POST /api/me/account/deactivate/` | active account | `409` while blocked |
| `POST /api/me/account/activate/` | deactivated account | the only call it may make besides `/api/me/` |
| `DELETE /api/me/account/` | active account | `409` while blocked; `503 IDENTITY_UNAVAILABLE` if Clerk refuses (nothing deleted) |

- A deactivated or deleted caller gets `403` with `details.reason`
  `account_inactive` or `account_deleted` on every other endpoint, and the
  socket closes with 4403.
- Reaching someone who is away also answers `403` with that reason: their
  portfolio and certificates, a project they own (unless you're on its team),
  a new conversation, a message in a one-to-one chat, or an "Interested"
  request.
- Chat participants (`account_status`) and team roster members
  (`account_status`) carry the status for the labels.

## Code

- Backend:
  - Domain: `domain/accounts/status.py` (rules), `domain/errors.py` (reason).
  - Application: `application/accounts/{lifecycle,lifecycle_ports,reachability}.py`.
  - Infrastructure: `persistence/account_lifecycle.py`, `auth/clerk_users.py`
    (standard-library HTTP, no new package), `account_lifecycle_wiring.py`.
  - Presentation: `presentation/api/{account_lifecycle,permissions}.py`.
  - Migration: `0027_account_status_inactive`.
- Frontend:
  - `features/manage-account` (Account status tab, the two pop-ups, the
    activation gate).
  - `widgets/app-header/ui/account-menu.tsx`, `src/proxy.ts`,
    `shared/lib/{next-path,account-status}.ts`.
  - Labels in `widgets/conversation-chat`, `widgets/conversation-list`, `widgets/team-roster`.
  - `MotionDialog` gained `dismissible={false}`.

## For upcoming issues

- **Contacting people:** any new invite, application, request or chat calls
  `ensure_reachable()` (`application/accounts/reachability.py`); new listings
  filter `status="active"`. Full rules: `backend-architecture` skill,
  "Deactivated and deleted accounts".
- **Share link (Kai) and other personal data:** remove it in
  `DjangoAccountLifecycleStore.erase()`. Records others depend on (payments,
  reviews, ratings) stay with `PROTECT` foreign keys and read "NextNode User".
- **Pending items** a new slice adds (e.g. Jobs applications) close in
  `DjangoPendingItems.close_for()` on delete.
- **Lost-access screen (Aliya):** reasons are now `account_inactive` and
  `account_deleted` (not `account_paused`).
- **Frontend:** label people with `account_status` via
  `@/shared/lib/account-status`; for non-dismissable questions use
  `MotionDialog dismissible={false}`; close dialogs before any sign-out
  (`frontend-architecture` skill, section on `cacheComponents`).
- **Testing sign-in:** Clerk test emails containing `+clerk_test` use the code
  `424242`.

## Tests

- Backend: `tests/test_account_lifecycle_api.py` and
  `tests/test_account_lifecycle_domain.py`. The A0 contract tests are updated
  for the rename.
- Frontend: `features/manage-account/**/*.test.*`,
  `entities/conversation/model/conversation.test.ts`, the roster test and
  `shared/lib/next-path.test.ts`.
- E2E: `e2e/auth.spec.ts` checks the signed-out → sign-up → onboarding → back
  redirect.
- Regression tests for the two fixes above:
  `widgets/app-header/ui/account-menu.test.tsx` and the dialog and gate tests.
  Clerk deletion: `tests/test_clerk_users.py`.

**Local Vitest tip:** if `npx vitest run` fails with "failed to find the current
suite", the terminal is in a lowercase `c:\...` path. Run it from `C:\...`
(PowerShell: `Set-Location "C:\Users\...\NextNode\frontend"`).

## Manual test

1. Sign in as a developer who leads a started developer project. Open the
   profile icon → Manage account → Account status → Deactivate. Read the first
   pop-up, then confirm. You're signed out to sign-in.
2. As a teammate: the roster shows "Deactivated". The project page shows "Is
   this project still active?". The one-to-one chat with them is read-only,
   and the team chat still works.
3. Sign in again as the first developer: answer **No** (you're signed out),
   then sign in and answer **Yes** (you're back).
4. As a member of an unfinished client project, try both actions: the first
   pop-up names the project and the button stays disabled.
5. Delete a test account. You land on sign-up. The Clerk user is gone, and
   teammates see "NextNode User" in old chats.
6. Signed out, open `/projects`: sign-up, then the role choice, then back on
   `/projects`.
