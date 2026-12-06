"""Django adapters for the Jobs ports (NN-52). ORM models never leave this module."""

from __future__ import annotations

from datetime import date

from django.db import transaction
from django.db.models import QuerySet

from nextnode.domain.accounts import AccountStatus, SkillName
from nextnode.domain.jobs import Job, JobStatus, JobSubmission
from nextnode.infrastructure.persistence.job_models import JobModel, JobSubmissionModel
from nextnode.infrastructure.persistence.models import SkillModel


def _rows() -> QuerySet[JobModel]:
    return JobModel.objects.prefetch_related("skills").order_by("-created_at", "-id")


def _to_job(row: JobModel) -> Job:
    return Job(
        id=row.id,
        client_account_id=row.client_id,
        title=row.title,
        description=row.description,
        skills=tuple(SkillName(s.key, s.label) for s in sorted(row.skills.all(), key=lambda s: s.key)),
        start_date=row.start_date,
        due_date=row.due_date,
        state=JobStatus(row.state),
        taken_by_account_id=row.taken_by_id,
        created_at=row.created_at,
        taken_at=row.taken_at,
        submitted_at=row.submitted_at,
        approved_at=row.approved_at,
    )


class DjangoJobRepository:
    def add(self, job: Job) -> Job:
        with transaction.atomic():
            row = JobModel.objects.create(
                client_id=job.client_account_id,
                title=job.title,
                description=job.description,
                start_date=job.start_date,
                due_date=job.due_date,
                state=job.state.value,
                created_at=job.created_at,
            )
            row.skills.set(SkillModel.objects.filter(key__in=[s.key for s in job.skills]))
        stored = self.get(row.id)
        assert stored is not None
        return stored

    def get(self, job_id: int) -> Job | None:
        row = _rows().filter(pk=job_id).first()
        return _to_job(row) if row else None

    def get_for_update(self, job_id: int) -> Job | None:
        if not list(JobModel.objects.select_for_update().filter(pk=job_id).values_list("pk", flat=True)):
            return None
        return self.get(job_id)

    def save(self, job: Job) -> None:
        JobModel.objects.filter(pk=job.id).update(
            state=job.state.value,
            taken_by_id=job.taken_by_account_id,
            taken_at=job.taken_at,
            submitted_at=job.submitted_at,
            approved_at=job.approved_at,
        )

    def open_feed(self, today: date, limit: int) -> list[Job]:
        rows = _rows().filter(
            state=JobModel.State.OPEN,
            due_date__gte=today,  # past its due date: expired, never in the feed
            client__status=AccountStatus.ACTIVE.value,  # deactivated or deleted clients: not listed (A0)
        )
        return [_to_job(row) for row in rows[:limit]]

    def posted_by(self, client_account_id: int) -> list[Job]:
        return [_to_job(row) for row in _rows().filter(client_id=client_account_id)]

    def taken_by(self, developer_account_id: int) -> list[Job]:
        return [_to_job(row) for row in _rows().filter(taken_by_id=developer_account_id)]


def _to_submission(row: JobSubmissionModel) -> JobSubmission:
    return JobSubmission(
        id=row.id,
        job_id=row.job_id,
        developer_account_id=row.developer_id,
        storage_key=row.storage_key,
        filename=row.filename,
        size_bytes=row.size_bytes,
        note=row.note,
        submitted_at=row.submitted_at,
    )


class DjangoJobSubmissionRepository:
    def add(self, submission: JobSubmission) -> JobSubmission:
        row = JobSubmissionModel.objects.create(
            id=submission.id,
            job_id=submission.job_id,
            developer_id=submission.developer_account_id,
            storage_key=submission.storage_key,
            filename=submission.filename,
            size_bytes=submission.size_bytes,
            note=submission.note,
            submitted_at=submission.submitted_at,
        )
        return _to_submission(row)

    def for_job(self, job_id: int) -> JobSubmission | None:
        row = JobSubmissionModel.objects.filter(job_id=job_id).first()
        return _to_submission(row) if row else None
