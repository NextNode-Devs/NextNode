"""Client stars (NN-44, #187). Registered through ``phase3_models.py``."""

from django.db import models

from nextnode.infrastructure.persistence.models import AccountModel, ProjectModel


class ProjectStarModel(models.Model):
    project = models.ForeignKey(ProjectModel, on_delete=models.CASCADE, related_name="stars")
    client = models.ForeignKey(AccountModel, on_delete=models.CASCADE, related_name="+")
    created_at = models.DateTimeField()

    class Meta:
        db_table = "project_star"
        constraints = (
            models.UniqueConstraint(fields=("project", "client"), name="one_star_per_client_per_project"),
        )

    def __str__(self) -> str:
        return f"star on project {self.project_id} by {self.client_id}"
