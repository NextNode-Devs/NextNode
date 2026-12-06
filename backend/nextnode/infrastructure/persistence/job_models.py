"""Jobs (NN-52, #195). Kept out of ``models.py`` for its 500-line limit;
``models.py`` imports this module so Django registers it.

A job is a record others depend on once taken (the developer's work, the
client's approval), so its foreign keys are ``PROTECT`` and a deleted account
shows as "NextNode User"."""

import uuid

from django.db import models
from django.db.models import F, Q

from nextnode.infrastructure.persistence.models import AccountModel, SkillModel


class JobModel(models.Model):
    class State(models.TextChoices):  # "expired" is worked out from the date, never stored
        OPEN = "open"
        TAKEN = "taken"
        SUBMITTED = "submitted"
        APPROVED = "approved"

    client = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="jobs_posted")
    title = models.CharField(max_length=100)
    description = models.TextField(max_length=2000)
    skills = models.ManyToManyField(SkillModel, related_name="jobs", db_table="job_skill")
    start_date = models.DateField()
    due_date = models.DateField(db_index=True)
    state = models.CharField(max_length=16, choices=State.choices, default=State.OPEN, db_index=True)
    taken_by = models.ForeignKey(
        AccountModel, on_delete=models.PROTECT, related_name="jobs_taken", null=True, blank=True
    )
    created_at = models.DateTimeField()
    taken_at = models.DateTimeField(null=True, blank=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    approved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "job"
        ordering = ("-created_at", "-id")
        constraints = (
            models.CheckConstraint(
                condition=Q(state__in=["open", "taken", "submitted", "approved"]), name="job_state_valid"
            ),
            models.CheckConstraint(condition=Q(due_date__gte=F("start_date")), name="job_due_after_start"),
            # Open has nobody; every later state has its one developer.
            models.CheckConstraint(
                condition=Q(state="open", taken_by__isnull=True)
                | (~Q(state="open") & Q(taken_by__isnull=False)),
                name="job_taken_by_matches_state",
            ),
            models.CheckConstraint(condition=~Q(taken_by=F("client")), name="job_not_taken_by_its_client"),
        )

    def __str__(self) -> str:
        return f"job {self.id} ({self.state})"


class JobSubmissionModel(models.Model):
    """One ZIP per job. The bytes live in ``FileStorage`` under ``storage_key``."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    job = models.OneToOneField(JobModel, on_delete=models.PROTECT, related_name="submission")
    developer = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="job_submissions")
    storage_key = models.CharField(max_length=64, unique=True)
    filename = models.CharField(max_length=200)
    size_bytes = models.PositiveIntegerField()
    note = models.TextField(max_length=1000, blank=True)
    submitted_at = models.DateTimeField()

    class Meta:
        db_table = "job_submission"

    def __str__(self) -> str:
        return self.filename
