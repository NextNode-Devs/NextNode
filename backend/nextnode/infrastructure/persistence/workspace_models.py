"""Workspace extras (NN-53, #194): meeting links and the updates feed.
Registered through ``phase3_models.py``."""

from django.db import models
from django.db.models import Q

from nextnode.infrastructure.persistence.models import AccountModel, ProjectModel


class VideoLinkModel(models.Model):
    project = models.ForeignKey(ProjectModel, on_delete=models.CASCADE, related_name="video_links")
    title = models.CharField(max_length=80)
    url = models.URLField(max_length=500)
    kind = models.CharField(max_length=8)  # once | weekly
    starts_at = models.DateTimeField(null=True, blank=True)
    days = models.CharField(max_length=40, blank=True)  # "mon,thu"
    time = models.CharField(max_length=5, blank=True)  # "10:00"
    added_by = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField()

    class Meta:
        db_table = "project_video_link"
        ordering = ("created_at", "id")
        constraints = (
            models.CheckConstraint(
                condition=Q(kind="once", starts_at__isnull=False)
                | (Q(kind="weekly") & ~Q(days="") & ~Q(time="")),
                name="video_link_schedule_complete",
            ),
        )

    def __str__(self) -> str:
        return f"{self.title} ({self.kind}) on project {self.project_id}"


class ProjectUpdateModel(models.Model):
    project = models.ForeignKey(ProjectModel, on_delete=models.CASCADE, related_name="updates")
    author = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="+")
    author_role = models.CharField(max_length=8)  # client | lead | member
    body = models.TextField(max_length=1000)
    milestone_sequence = models.PositiveSmallIntegerField(null=True, blank=True)
    created_at = models.DateTimeField()

    class Meta:
        db_table = "project_update"
        ordering = ("-created_at", "-id")
        indexes = (models.Index(fields=["project", "-created_at"], name="project_update_feed"),)

    def __str__(self) -> str:
        return f"update on project {self.project_id} by {self.author_id}"
