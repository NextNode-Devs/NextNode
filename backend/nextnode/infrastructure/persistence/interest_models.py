"""Interest requests and project handover (NN-43, #186). Registered through
``phase3_models.py``."""

from django.db import models
from django.db.models import Q

from nextnode.infrastructure.persistence.models import AccountModel, ProjectModel


class InterestRequestModel(models.Model):
    """A client's request to one developer about buying their project."""

    project = models.ForeignKey(ProjectModel, on_delete=models.CASCADE, related_name="interest_requests")
    client = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="interest_sent")
    developer = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="interest_received")
    message = models.TextField(max_length=1000)
    status = models.CharField(max_length=16, default="pending")  # pending | accepted | declined
    lead_requested = models.BooleanField(default=False)
    conversation_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField()
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "interest_request"
        ordering = ("-created_at", "-id")
        constraints = (
            models.CheckConstraint(
                condition=Q(status__in=("pending", "accepted", "declined")), name="interest_status_valid"
            ),
            models.UniqueConstraint(
                fields=["project", "client"],
                condition=Q(status__in=("pending", "accepted")),
                name="interest_one_live_per_client",
            ),
        )

    def __str__(self) -> str:
        return f"Interest {self.pk} in project {self.project_id} ({self.status})"


class HandoverModel(models.Model):
    """The Team Lead's offer to hand a developer project over to a client."""

    project = models.ForeignKey(ProjectModel, on_delete=models.CASCADE, related_name="handovers")
    interest = models.ForeignKey(InterestRequestModel, on_delete=models.CASCADE, related_name="handovers")
    lead = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="handovers_offered")
    client = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="handovers_received")
    price_cents = models.PositiveIntegerField()
    status = models.CharField(max_length=16, default="offered")  # offered | accepted | declined | withdrawn
    offered_at = models.DateTimeField()
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "handover"
        ordering = ("-offered_at", "-id")
        constraints = (
            models.CheckConstraint(
                condition=Q(status__in=("offered", "accepted", "declined", "withdrawn")),
                name="handover_status_valid",
            ),
            models.UniqueConstraint(
                fields=["project"], condition=Q(status="offered"), name="handover_one_offered_per_project"
            ),
        )

    def __str__(self) -> str:
        return f"Handover {self.pk} of project {self.project_id} ({self.status})"
