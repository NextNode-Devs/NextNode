"""A developer's experience and education entries on their portfolio. Kept out
of ``models.py`` for its 500-line limit; ``models.py`` imports this module so
Django registers it.

Personal data: erased with the account (``DjangoAccountLifecycleStore.erase()``)."""

from django.db import models
from django.db.models import Q

from nextnode.infrastructure.persistence.models import DeveloperProfileModel


class PortfolioExperienceModel(models.Model):
    developer = models.ForeignKey(DeveloperProfileModel, on_delete=models.CASCADE, related_name="experience")
    position = models.PositiveSmallIntegerField()
    kind = models.CharField(max_length=16)  # work | education | certification | achievement
    title = models.CharField(max_length=100)
    organization = models.CharField(max_length=100, blank=True)
    period = models.CharField(max_length=40, blank=True)
    description = models.TextField(max_length=500, blank=True)

    class Meta:
        db_table = "portfolio_experience"
        ordering = ("position",)
        constraints = (
            models.UniqueConstraint(
                fields=["developer", "position"], name="portfolio_experience_position_unique"
            ),
            models.CheckConstraint(
                condition=Q(kind__in=["work", "education", "certification", "achievement"]),
                name="portfolio_experience_kind_valid",
            ),
        )

    def __str__(self) -> str:
        return self.title
