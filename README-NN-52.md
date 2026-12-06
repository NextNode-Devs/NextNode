# NN-52 · Jobs (#195)

Owner: Kai (`KaiNabea`). Cross-tester: Jayraj (`jayparmarsectionA`). Trace:
Stakeholder Meeting 2, Q2 (in scope, Team Lead, 28 Nov 2026).

Clients post small tasks; developers browse them, take one, finish it and
send the code; the client approves.

## Using it

- **Jobs** is a tab in the main navigation (`/jobs`, signed in only).
- **Clients** see the jobs they posted, each marked with its status
  (Expired included), and **Post a job** (`/jobs/new`): a title, a
  description, the skills required, and a start and due date.
- **Developers** see **Open jobs** (the feed) and **Jobs you took**. Opening a
  job shows **Take this job** (asks first). Once taken, its developer
  submits **one ZIP** of the code with an optional note.
- The client downloads the ZIP from the job page and **approves** it (asks
  first). The developer can download their own submission too.

## Rules (checked in the form, and again by the API)

| Rule | Where |
| --- | --- |
| Only clients post; only developers take, so nobody takes their own job | `Jobs._client` / `_developer`, `Job.take` |
| Neither date before today. "Today" is **Toronto's date** | `check_timeline`, `JobDeps.today()` |
| Due date at most **one calendar month** after the start (31 Jan → 28/29 Feb) | `one_month_after` |
| `Open → Taken → Submitted → Approved`; **Expired** is worked out, never stored | `Job.status(today)` |
| An open job past its due date leaves the feed and the API listing; its client still sees it, "Expired" | `open_feed`, `Jobs._visible` |
| One developer per job; a second gets 404 (it's gone from their view) | `Job.take`, DB check constraints |
| A taken job doesn't expire: its developer can still submit after the due date | `Job.status` |
| Code is **one real ZIP** with files in it (extension and bytes), same size limit and private storage as requirement documents | `check_code_archive`, `FileStorage` |
| Only the job's client and its developer can download the ZIP | `Jobs.download` |
| Jobs of a deactivated or deleted client leave the feed and close to other developers | `open_feed`, `_visible` |
| **Paying the developer is "Planned"** (A11): no funds are held or paid out | `JobPaymentNote` |

Client wording (B7): a submission is "Waiting for your check" for the client;
the submitted ZIP is shown as "Code files".

## API

| Method | Path | Who |
| --- | --- | --- |
| GET | `/api/jobs/` | clients: their jobs; developers: the open feed |
| POST | `/api/jobs/` | clients |
| GET | `/api/jobs/taken/` | developers: jobs they took |
| GET | `/api/jobs/{id}/` | its client, its developer, or any developer while it's open |
| POST | `/api/jobs/{id}/take/` | developers |
| POST | `/api/jobs/{id}/submission/` | the developer who took it; multipart `file` (ZIP) + `note` |
| GET | `/api/jobs/{id}/submission/file/` | its client and its developer |
| POST | `/api/jobs/{id}/approve/` | its client |

## Code

- Backend: `domain/jobs/` (`job.py`, `files.py`), `application/jobs/`,
  `persistence/job_models.py` (its own module) + `jobs.py`,
  `infrastructure/job_wiring.py`, `presentation/api/jobs.py`. Migration
  `00xx_jobs` (generate it; renumber after rebasing on `develop`). Tests:
  `tests/test_jobs_domain.py`, `tests/test_jobs_api.py`.
- Frontend: `entities/job`, `features/post-job`, `take-job`,
  `submit-job-work`, `download-job-files`, `approve-job`, views `jobs`,
  `new-job`, `job-detail`, routes under `app/jobs`, the **Jobs** tab in
  `widgets/app-header`, `/jobs` added to the sign-in gate in `proxy.ts`, and a
  shared `ConfirmButton` molecule.

## Follow-ups (not in this item)

- Deleting an account (NN-48): a client's open jobs already leave the feed;
  a taken job whose developer deletes their account stays "Taken". Closing
  those in `DjangoPendingItems.close_for()` needs a decision on a "Closed"
  job state.
- The feed shows the newest 100 open jobs, with no filters yet.
- No "request changes" step: the spec's flow ends at approval.
