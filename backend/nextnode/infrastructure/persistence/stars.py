"""Django adapter for NN-44's ``StarStore`` (#187). ORM models never leave this module."""

from __future__ import annotations

from datetime import datetime

from django.db.models import Count

from nextnode.infrastructure.persistence.star_models import ProjectStarModel


class DjangoStarStore:
    def add(self, project_id: int, account_id: int, at: datetime) -> None:
        ProjectStarModel.objects.get_or_create(
            project_id=project_id, client_id=account_id, defaults={"created_at": at}
        )

    def remove(self, project_id: int, account_id: int) -> None:
        ProjectStarModel.objects.filter(project_id=project_id, client_id=account_id).delete()

    def counts(self, project_ids: list[int]) -> dict[int, int]:
        rows = (
            ProjectStarModel.objects.filter(project_id__in=project_ids)
            .values("project_id")
            .annotate(n=Count("id"))
        )
        return {row["project_id"]: row["n"] for row in rows}

    def starred(self, account_id: int, project_ids: list[int]) -> set[int]:
        return set(
            ProjectStarModel.objects.filter(client_id=account_id, project_id__in=project_ids).values_list(
                "project_id", flat=True
            )
        )
