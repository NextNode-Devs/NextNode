"""Lead and member replacement on client projects (A10, #184). Registered
through ``phase3_models.py``."""

from django.db import models
from django.db.models import Q

from nextnode.infrastructure.persistence.models import AccountModel, ProjectModel
from nextnode.infrastructure.persistence.start_gate_models import OfferModel


class LeadProposalModel(models.Model):
    """The team proposes a new Team Lead; only the client decides, once."""

    project = models.ForeignKey(ProjectModel, on_delete=models.CASCADE, related_name="lead_proposals")
    candidate = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="+")
    proposed_by = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="+")
    outgoing_lead = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="+", null=True)
    proposed_at = models.DateTimeField()
    status = models.CharField(max_length=16, default="pending")  # pending | approved | declined
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "lead_proposal"
        ordering = ("-proposed_at", "-id")
        constraints = (
            models.UniqueConstraint(
                fields=["project"], condition=Q(status="pending"), name="lead_proposal_one_open"
            ),
            models.CheckConstraint(
                condition=Q(status__in=["pending", "approved", "declined"]), name="lead_proposal_status_valid"
            ),
        )

    def __str__(self) -> str:
        return f"lead proposal for project {self.project_id} ({self.status})"


class OfferCoSignatureModel(models.Model):
    """A replacement Team Lead signs the current, accepted offer version (no new
    version: the client doesn't accept again)."""

    offer = models.ForeignKey(OfferModel, on_delete=models.PROTECT, related_name="co_signatures")
    lead = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="+")
    proposal = models.OneToOneField(LeadProposalModel, on_delete=models.PROTECT, related_name="signature")
    signed_at = models.DateTimeField()

    class Meta:
        db_table = "offer_co_signature"

    def __str__(self) -> str:
        return f"co-signature on offer {self.offer_id}"
