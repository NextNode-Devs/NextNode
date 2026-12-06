"""The container's Jobs wiring (NN-52, #195). Kept out of ``container.py`` for
its 500-line limit; ``Container`` inherits it, so tests still swap the stores
with ``override_container(job_store=..., job_submission_store=...)``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from nextnode.application.jobs.ports import JobRepository, JobSubmissionRepository
from nextnode.application.jobs.use_cases import JobDeps, Jobs
from nextnode.infrastructure.persistence.jobs import DjangoJobRepository, DjangoJobSubmissionRepository


@dataclass(frozen=True, kw_only=True)
class JobWiring:
    job_store: JobRepository = field(default_factory=DjangoJobRepository)
    job_submission_store: JobSubmissionRepository = field(default_factory=DjangoJobSubmissionRepository)

    @property
    def jobs(self) -> Jobs:
        c: Any = self  # the Container, which holds the shared adapters below
        return Jobs(
            JobDeps(
                jobs=self.job_store,
                submissions=self.job_submission_store,
                skills=c.skills,
                storage=c.file_storage,  # the same private storage as requirement documents
                names=c.account_names,
                clock=c.clock,
                uow=c.uow,
                limits=c.upload_limits,
                statuses=c.account_statuses,
            )
        )
