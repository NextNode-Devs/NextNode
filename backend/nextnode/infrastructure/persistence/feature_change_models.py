"""Feature changes after signing (NN-46, #189). Registered through ``phase3_models.py``.

A change is written once by the client and decided once by the Team Lead
(``proposed`` -> ``accepted`` | ``declined``). It is a record others depend
on, so the people on it are ``PROTECT``ed: a deleted account shows as
"NextNode User" (NN-48). ``FeatureChangeSeenModel`` is ``seen_by``: one row per
person who opened the change.
"""

from django.db import models
from django.db.models import Q

from nextnode.infrastructure.persistence.models import AccountModel, ProjectModel


class FeatureChangeModel(models.Model):
    class Kind(models.TextChoices):
        ADD = "add"
        REMOVE = "remove"

    class Status(models.TextChoices):
        PROPOSED = "proposed"
        ACCEPTED = "accepted"
        DECLINED = "declined"

    project = models.ForeignKey(ProjectModel, on_delete=models.PROTECT, related_name="feature_changes")
    kind = models.CharField(max_length=8, choices=Kind.choices)
    text = models.TextField(max_length=1000)
    proposed_by = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PROPOSED)
    decided_by = models.ForeignKey(
        AccountModel, on_delete=models.PROTECT, related_name="+", null=True, blank=True
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    decline_reason = models.CharField(max_length=500, blank=True)

    class Meta:
        db_table = "feature_change"
        ordering = ("-created_at", "-id")
        constraints = (
            models.CheckConstraint(condition=Q(kind__in=["add", "remove"]), name="feature_change_kind_valid"),
            models.CheckConstraint(
                condition=Q(
                    status="proposed", decided_by__isnull=True, decided_at__isnull=True, decline_reason=""
                )
                | Q(status="accepted", decided_by__isnull=False, decided_at__isnull=False, decline_reason="")
                | (
                    Q(status="declined", decided_by__isnull=False, decided_at__isnull=False)
                    & ~Q(decline_reason="")
                ),
                name="feature_change_decision_matches_status",
            ),
        )

    def __str__(self) -> str:
        return f"feature change {self.id} ({self.kind}, {self.status}) on project {self.project_id}"


class FeatureChangeSeenModel(models.Model):
    change = models.ForeignKey(FeatureChangeModel, on_delete=models.CASCADE, related_name="seen_by")
    account = models.ForeignKey(AccountModel, on_delete=models.CASCADE, related_name="+")
    seen_at = models.DateTimeField()

    class Meta:
        db_table = "feature_change_seen"
        constraints = (
            models.UniqueConstraint(fields=("change", "account"), name="feature_change_seen_once"),
        )

    def __str__(self) -> str:
        return f"feature change {self.change_id} seen by {self.account_id}"
