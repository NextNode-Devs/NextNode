"""Ratings (A8, #182). Registered through ``phase3_models.py``."""

from django.db import models
from django.db.models import Q

from nextnode.infrastructure.persistence.models import AccountModel, ProjectModel


class RatingModel(models.Model):
    """Written once, never edited. ``ratee`` is empty for the client's rating of the team."""

    project = models.ForeignKey(ProjectModel, on_delete=models.PROTECT, related_name="ratings")
    rater = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="ratings_given")
    rater_type = models.CharField(max_length=8)  # client | lead
    kind = models.CharField(max_length=8)  # lead | team | member
    ratee = models.ForeignKey(
        AccountModel, on_delete=models.PROTECT, related_name="ratings_received", null=True
    )
    stars = models.PositiveSmallIntegerField()
    comment = models.TextField(max_length=600, blank=True)
    created_at = models.DateTimeField()

    class Meta:
        db_table = "rating"
        ordering = ("-created_at", "-id")
        constraints = (
            models.CheckConstraint(condition=Q(stars__gte=1, stars__lte=5), name="rating_stars_1_to_5"),
            models.CheckConstraint(
                condition=Q(kind="team", ratee__isnull=True) | (~Q(kind="team") & Q(ratee__isnull=False)),
                name="rating_ratee_matches_kind",
            ),
            models.UniqueConstraint(
                fields=["project", "rater", "ratee"],
                condition=Q(ratee__isnull=False),
                name="rating_once_per_person",
            ),
            models.UniqueConstraint(
                fields=["project", "rater"], condition=Q(kind="team"), name="rating_team_once"
            ),
        )

    def __str__(self) -> str:
        return f"{self.stars}-star {self.kind} rating on project {self.project_id}"
