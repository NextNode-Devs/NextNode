"""Django adapter for NN-53's ``WorkspaceStore`` (#194). ORM models never leave this module."""

from __future__ import annotations

from nextnode.domain.projects.workspace import MeetingSchedule, ProjectUpdate, VideoLink
from nextnode.infrastructure.persistence.workspace_models import ProjectUpdateModel, VideoLinkModel


def _to_link(row: VideoLinkModel) -> VideoLink:
    schedule = (
        MeetingSchedule("once", starts_at=row.starts_at)
        if row.kind == "once"
        else MeetingSchedule("weekly", days=tuple(d for d in row.days.split(",") if d), time=row.time)
    )
    return VideoLink(row.project_id, row.title, row.url, schedule, row.added_by_id, row.created_at, row.id)


def _to_update(row: ProjectUpdateModel) -> ProjectUpdate:
    return ProjectUpdate(
        row.project_id,
        row.author_id,
        row.author_role,
        row.body,
        row.milestone_sequence,
        row.created_at,
        row.id,
    )


class DjangoWorkspaceStore:
    def links(self, project_id: int) -> list[VideoLink]:
        return [_to_link(row) for row in VideoLinkModel.objects.filter(project_id=project_id)]

    def add_link(self, link: VideoLink) -> VideoLink:
        s = link.schedule
        row = VideoLinkModel.objects.create(
            project_id=link.project_id,
            title=link.title,
            url=link.url,
            kind=s.kind,
            starts_at=s.starts_at,
            days=",".join(s.days),
            time=s.time or "",
            added_by_id=link.added_by_account_id,
            created_at=link.created_at,
        )
        return _to_link(row)

    def remove_link(self, project_id: int, link_id: int) -> bool:
        deleted, _ = VideoLinkModel.objects.filter(project_id=project_id, pk=link_id).delete()
        return deleted > 0

    def updates(self, project_id: int) -> list[ProjectUpdate]:
        return [_to_update(row) for row in ProjectUpdateModel.objects.filter(project_id=project_id)]

    def add_update(self, update: ProjectUpdate) -> ProjectUpdate:
        row = ProjectUpdateModel.objects.create(
            project_id=update.project_id,
            author_id=update.author_account_id,
            author_role=update.author_role,
            body=update.body,
            milestone_sequence=update.milestone_sequence,
            created_at=update.created_at,
        )
        return _to_update(row)

    def latest_updates(self, project_ids: list[int]) -> dict[int, ProjectUpdate]:
        latest: dict[int, ProjectUpdate] = {}
        rows = ProjectUpdateModel.objects.filter(project_id__in=project_ids).order_by(
            "project_id", "-created_at", "-id"
        )
        for row in rows:
            latest.setdefault(row.project_id, _to_update(row))
        return latest
