"""Finishing a client project (A7, #181): the client's final approval and the
"Shipped projects" portfolio entries it writes. Registered through
``phase3_models.py``."""

from django.db import models
from django.db.models import Q

from nextnode.infrastructure.persistence.models import AccountModel, ProjectModel


class FinalApprovalModel(models.Model):
    """Written once, when the client approves the finished project; the project
    and team were archived at the same moment."""

    project = models.OneToOneField(ProjectModel, on_delete=models.PROTECT, related_name="final_approval")
    approved_by = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="final_approvals")
    approved_at = models.DateTimeField()
    final_payment_cents = models.PositiveIntegerField()  # the planned final payment (A11 charges it)

    class Meta:
        db_table = "project_final_approval"

    def __str__(self) -> str:
        return f"final approval of project {self.project_id}"


class ShippedProjectModel(models.Model):
    """One per team member per archived project. Confidential projects are
    written too but never leave the API (the flag is read live)."""

    project = models.ForeignKey(ProjectModel, on_delete=models.PROTECT, related_name="shipped_entries")
    account = models.ForeignKey(AccountModel, on_delete=models.CASCADE, related_name="shipped_projects")
    role = models.CharField(max_length=8)  # lead | member
    shipped_at = models.DateTimeField()

    class Meta:
        db_table = "portfolio_shipped_project"
        ordering = ("-shipped_at", "-id")
        constraints = (
            models.UniqueConstraint(fields=["project", "account"], name="shipped_once_per_member"),
            models.CheckConstraint(condition=Q(role__in=["lead", "member"]), name="shipped_role_valid"),
        )

    def __str__(self) -> str:
        return f"project {self.project_id} shipped by {self.account_id}"
