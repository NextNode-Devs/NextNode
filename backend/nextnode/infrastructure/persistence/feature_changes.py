"""Django adapter for NN-46's ``FeatureChangeStore`` (#189). ORM models never leave this module."""

from __future__ import annotations

from datetime import datetime

from nextnode.domain.feature_changes import FeatureChange, FeatureChangeKind, FeatureChangeStatus
from nextnode.infrastructure.persistence.feature_change_models import (
    FeatureChangeModel,
    FeatureChangeSeenModel,
)


def _entity(row: FeatureChangeModel) -> FeatureChange:
    return FeatureChange(
        id=row.id,
        project_id=row.project_id,
        kind=FeatureChangeKind(row.kind),
        text=row.text,
        proposed_by_account_id=row.proposed_by_id,
        created_at=row.created_at,
        status=FeatureChangeStatus(row.status),
        decided_by_account_id=row.decided_by_id,
        decided_at=row.decided_at,
        decline_reason=row.decline_reason or None,
    )


class DjangoFeatureChangeStore:
    def for_project(self, project_id: int) -> list[FeatureChange]:
        return [_entity(row) for row in FeatureChangeModel.objects.filter(project_id=project_id)]

    def project_of(self, change_id: int) -> int | None:
        return FeatureChangeModel.objects.filter(id=change_id).values_list("project_id", flat=True).first()

    def get(self, change_id: int, *, lock: bool = False) -> FeatureChange | None:
        rows = FeatureChangeModel.objects.filter(id=change_id)
        if lock:
            rows = rows.select_for_update()
        row = rows.first()
        return _entity(row) if row else None

    def add(self, change: FeatureChange) -> FeatureChange:
        row = FeatureChangeModel.objects.create(
            project_id=change.project_id,
            kind=change.kind.value,
            text=change.text,
            proposed_by_id=change.proposed_by_account_id,
            created_at=change.created_at,
        )
        return _entity(row)

    def save(self, change: FeatureChange) -> FeatureChange:
        # Only an open change is written; a second decision updates nothing and is refused.
        updated = FeatureChangeModel.objects.filter(
            id=change.id, status=FeatureChangeModel.Status.PROPOSED
        ).update(
            status=change.status.value,
            decided_by_id=change.decided_by_account_id,
            decided_at=change.decided_at,
            decline_reason=change.decline_reason or "",
        )
        if updated != 1:
            raise RuntimeError(f"Feature change {change.id} was already decided.")
        return _entity(FeatureChangeModel.objects.get(id=change.id))

    def seen(self, account_id: int, change_ids: list[int]) -> set[int]:
        return set(
            FeatureChangeSeenModel.objects.filter(
                account_id=account_id, change_id__in=change_ids
            ).values_list("change_id", flat=True)
        )

    def mark_seen(self, change_id: int, account_id: int, at: datetime) -> None:
        FeatureChangeSeenModel.objects.get_or_create(
            change_id=change_id, account_id=account_id, defaults={"seen_at": at}
        )
