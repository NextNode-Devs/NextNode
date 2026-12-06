"""Portfolio share links (Q4). Kept out of ``models.py`` for its 500-line
limit; ``models.py`` imports this module so Django registers it.

Personal data: erased with the account (``DjangoAccountLifecycleStore.erase()``)."""

from django.db import models
from django.db.models import Q

from nextnode.infrastructure.persistence.models import AccountModel


class PortfolioShareLinkModel(models.Model):
    account = models.ForeignKey(AccountModel, on_delete=models.CASCADE, related_name="portfolio_share_links")
    token = models.CharField(max_length=64, unique=True)  # 256 random bits, URL-safe
    created_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "portfolio_share_link"
        ordering = ("-created_at", "-id")
        constraints = (
            # One live link per developer: a new one stops the old one first.
            models.UniqueConstraint(
                fields=["account"],
                condition=Q(revoked_at__isnull=True),
                name="portfolio_share_link_one_live",
            ),
        )

    def __str__(self) -> str:
        return f"portfolio share link for account {self.account_id}"
