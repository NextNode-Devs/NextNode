"""Jobs (NN-52, #195): clients post small tasks; developers browse, take one,
submit their code as a ZIP, and the client approves.

Every rule is checked here or in the entity, so a request that skips the UI
gets the same answer. Who may see a job:
- its client, always (an expired job is shown to them as "Expired");
- the developer who took it;
- any other developer only while it is open and not past its due date, and
  only while its client's account is active. Everyone else gets 404.

Paying the developer is "Planned" (A11): nothing here holds or moves money.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import date, datetime
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from nextnode.application.accounts.dto import SkillView
from nextnode.application.accounts.lifecycle_ports import AccountStatuses
from nextnode.application.accounts.ports import SkillRepository, UnitOfWork
from nextnode.application.accounts.reachability import ensure_reachable
from nextnode.application.conversations.ports import AccountNames, Clock
from nextnode.application.jobs.dto import JobCommand, JobFile, JobView, JobViewer, PersonView, SubmissionView
from nextnode.application.jobs.ports import JobRepository, JobSubmissionRepository
from nextnode.application.ports import Actor
from nextnode.application.projects.documents import Upload
from nextnode.application.projects.ports import FileStorage
from nextnode.domain.accounts import Role
from nextnode.domain.errors import DomainError, ForbiddenError, NotFoundError, ValidationError
from nextnode.domain.jobs import Job, JobStatus, JobSubmission, check_code_archive, clean_note
from nextnode.domain.jobs.files import CONTENT_TYPE, FILE_FIELD
from nextnode.domain.projects import UploadLimits
from nextnode.domain.projects.documents import clean_filename, ensure_size_allowed

# "Today" for the date rules: where the team and its demo run (as the frontend's dates).
LOCAL_ZONE = ZoneInfo("America/Toronto")
FEED_LIMIT = 100
JOB_NOT_FOUND = "We couldn't find that job. It may have been taken or passed its due date."
NOT_SET_UP = "Finish setting up your account first."
CLIENTS_ONLY = "Only clients can post jobs."
DEVELOPERS_ONLY = "Only developers can take jobs."


@dataclass
class JobDeps:
    jobs: JobRepository
    submissions: JobSubmissionRepository
    skills: SkillRepository
    storage: FileStorage
    names: AccountNames
    clock: Clock
    uow: UnitOfWork
    limits: UploadLimits
    statuses: AccountStatuses | None = None
    new_id: Callable[[], UUID] = uuid4

    def today(self) -> date:
        return self.clock.now().astimezone(LOCAL_ZONE).date()


def _iso(moment: datetime | None) -> str | None:
    return moment.isoformat() if moment else None


class Jobs:
    def __init__(self, deps: JobDeps) -> None:
        self._d = deps

    # --- views ------------------------------------------------------------------------

    def _views(
        self, actor: Actor, jobs: list[Job], today: date, with_submission: bool = False
    ) -> list[JobView]:
        ids = {j.client_account_id for j in jobs} | {
            j.taken_by_account_id for j in jobs if j.taken_by_account_id
        }
        names = self._d.names.names(sorted(ids))
        return [self._view(actor, job, today, names, with_submission) for job in jobs]

    def _view(
        self, actor: Actor, job: Job, today: date, names: dict[int, str], with_submission: bool
    ) -> JobView:
        assert job.id is not None
        status = job.status(today)
        is_owner = actor.account_id == job.client_account_id
        is_taker = actor.account_id is not None and actor.account_id == job.taken_by_account_id
        submission = None
        if (
            with_submission
            and (is_owner or is_taker)
            and job.state in (JobStatus.SUBMITTED, JobStatus.APPROVED)
        ):
            found = self._d.submissions.for_job(job.id)
            if found is not None:
                submission = SubmissionView(
                    found.filename, found.size_bytes, found.note, _iso(found.submitted_at)
                )
        taker = job.taken_by_account_id
        return JobView(
            id=job.id,
            title=job.title,
            description=job.description,
            skills=[SkillView.of(skill) for skill in job.skills],
            start_date=job.start_date.isoformat(),
            due_date=job.due_date.isoformat(),
            status=status.value,
            client=PersonView(job.client_account_id, names.get(job.client_account_id, "NextNode User")),
            taken_by=PersonView(taker, names.get(taker, "NextNode User")) if taker else None,
            created_at=_iso(job.created_at),
            taken_at=_iso(job.taken_at),
            submitted_at=_iso(job.submitted_at),
            approved_at=_iso(job.approved_at),
            submission=submission,
            viewer=JobViewer(
                is_owner=is_owner,
                is_taker=is_taker,
                can_take=actor.role is Role.DEVELOPER and status is JobStatus.OPEN and not is_owner,
                can_submit=is_taker and job.state is JobStatus.TAKEN,
                can_approve=is_owner and job.state is JobStatus.SUBMITTED,
            ),
        )

    def _one(self, actor: Actor, job: Job, today: date) -> JobView:
        return self._views(actor, [job], today, with_submission=True)[0]

    # --- who ----------------------------------------------------------------------------

    @staticmethod
    def _account(actor: Actor) -> int:
        if actor.account_id is None:
            raise ForbiddenError(NOT_SET_UP)
        return actor.account_id

    def _client(self, actor: Actor) -> int:
        account_id = self._account(actor)
        if actor.role is not Role.CLIENT:
            raise ForbiddenError(CLIENTS_ONLY)
        return account_id

    def _developer(self, actor: Actor) -> int:
        account_id = self._account(actor)
        if actor.role is not Role.DEVELOPER:
            raise ForbiddenError(DEVELOPERS_ONLY)
        return account_id

    def _visible(self, actor: Actor, job: Job | None, today: date) -> Job:
        """404 for anyone who may not see it, so the refusal reveals nothing."""
        if job is None:
            raise NotFoundError(JOB_NOT_FOUND)
        if actor.account_id in (job.client_account_id, job.taken_by_account_id):
            return job
        if actor.role is not Role.DEVELOPER or job.status(today) is not JobStatus.OPEN:
            raise NotFoundError(JOB_NOT_FOUND)
        try:
            ensure_reachable(self._d.statuses, [job.client_account_id])  # NN-48: closed with its client
        except DomainError:
            raise NotFoundError(JOB_NOT_FOUND) from None
        return job

    # --- reading ------------------------------------------------------------------------

    def browse(self, actor: Actor) -> list[JobView]:
        """Clients: the jobs they posted. Developers: the open feed."""
        account_id = self._account(actor)
        today = self._d.today()
        if actor.role is Role.CLIENT:
            return self._views(actor, self._d.jobs.posted_by(account_id), today)
        self._developer(actor)
        return self._views(actor, self._d.jobs.open_feed(today, FEED_LIMIT), today)

    def taken(self, actor: Actor) -> list[JobView]:
        developer_id = self._developer(actor)
        return self._views(actor, self._d.jobs.taken_by(developer_id), self._d.today())

    def get(self, actor: Actor, job_id: int) -> JobView:
        self._account(actor)
        today = self._d.today()
        return self._one(actor, self._visible(actor, self._d.jobs.get(job_id), today), today)

    # --- the client ---------------------------------------------------------------------

    def post(self, actor: Actor, command: JobCommand) -> JobView:
        client_id = self._client(actor)
        today = self._d.today()
        job = Job.create(
            client_id,
            title=command.title,
            description=command.description,
            skills=command.skills,
            start_date=command.start_date,
            due_date=command.due_date,
            today=today,
        )
        with self._d.uow.atomic():
            stored_skills = tuple(self._d.skills.upsert_many(list(job.skills)))
            stored = self._d.jobs.add(replace(job, skills=stored_skills, created_at=self._d.clock.now()))
        return self._one(actor, stored, today)

    def approve(self, actor: Actor, job_id: int) -> JobView:
        client_id = self._client(actor)
        today = self._d.today()
        with self._d.uow.atomic():
            job = self._visible(actor, self._d.jobs.get_for_update(job_id), today)
            approved = job.approve(client_id, self._d.clock.now())
            self._d.jobs.save(approved)
        return self._one(actor, approved, today)

    # --- the developer ------------------------------------------------------------------

    def take(self, actor: Actor, job_id: int) -> JobView:
        developer_id = self._developer(actor)
        today = self._d.today()
        with self._d.uow.atomic():
            job = self._visible(actor, self._d.jobs.get_for_update(job_id), today)  # 404 if its client left
            taken = job.take(developer_id, today, self._d.clock.now())
            self._d.jobs.save(taken)
        return self._one(actor, taken, today)

    def submit(self, actor: Actor, job_id: int, upload: Upload | None, note: str) -> JobView:
        developer_id = self._developer(actor)
        today = self._d.today()
        with self._d.uow.atomic():
            job = self._visible(actor, self._d.jobs.get_for_update(job_id), today)
            now = self._d.clock.now()
            submitted = job.submit(developer_id, now)  # who and when, before the file
            if upload is None:
                message = "Choose your ZIP file."
                raise ValidationError(message, {FILE_FIELD: [message]})
            cleaned_note = clean_note(note)
            ensure_size_allowed(upload.size, self._d.limits)
            content = upload.read()
            ensure_size_allowed(len(content), self._d.limits)  # the declared size can lie
            check_code_archive(upload.filename, content)
            submission_id = self._d.new_id()
            key = submission_id.hex
            self._d.storage.save(key, content)
            try:
                self._d.submissions.add(
                    JobSubmission(
                        id=submission_id,
                        job_id=job_id,
                        developer_account_id=developer_id,
                        storage_key=key,
                        filename=clean_filename(upload.filename),
                        size_bytes=len(content),
                        note=cleaned_note,
                        submitted_at=now,
                    )
                )
                self._d.jobs.save(submitted)
            except Exception:
                self._d.storage.delete(key)
                raise
        return self._one(actor, submitted, today)

    # --- the code files -----------------------------------------------------------------

    def download(self, actor: Actor, job_id: int) -> JobFile:
        """The job's client and its developer only; anyone else gets 404."""
        account_id = self._account(actor)
        job = self._d.jobs.get(job_id)
        if job is None or account_id not in (job.client_account_id, job.taken_by_account_id):
            raise NotFoundError(JOB_NOT_FOUND)
        submission = self._d.submissions.for_job(job_id)
        if submission is None:
            raise NotFoundError("No code has been submitted for this job yet.")
        content = self._d.storage.read(submission.storage_key)
        return JobFile(filename=submission.filename, content_type=CONTENT_TYPE, content=content)
