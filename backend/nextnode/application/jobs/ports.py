"""What the Jobs use cases (NN-52) need. Django adapters implement them."""

from __future__ import annotations

from datetime import date
from typing import Protocol

from nextnode.domain.jobs import Job, JobSubmission


class JobRepository(Protocol):
    def add(self, job: Job) -> Job:
        """Stores a new job; its skills must already be stored. Returns it with its id."""
        ...

    def get(self, job_id: int) -> Job | None: ...

    def get_for_update(self, job_id: int) -> Job | None:
        """Locks the job until the transaction ends."""
        ...

    def save(self, job: Job) -> None:
        """Stores the state and who took it, and when."""
        ...

    def open_feed(self, today: date, limit: int) -> list[Job]:
        """Open jobs whose due date hasn't passed, from active clients, newest first."""
        ...

    def posted_by(self, client_account_id: int) -> list[Job]:
        """Every job the client posted, expired ones included, newest first."""
        ...

    def taken_by(self, developer_account_id: int) -> list[Job]:
        """Jobs the developer took, newest first."""
        ...


class JobSubmissionRepository(Protocol):
    def add(self, submission: JobSubmission) -> JobSubmission: ...

    def for_job(self, job_id: int) -> JobSubmission | None: ...
