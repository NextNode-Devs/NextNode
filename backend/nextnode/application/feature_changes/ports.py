"""What feature changes (NN-46, #189) need from storage. The Django adapter
implements it; tests use an in-memory fake."""

from __future__ import annotations

from datetime import datetime
from typing import Protocol

from nextnode.domain.feature_changes import FeatureChange


class FeatureChangeStore(Protocol):
    def for_project(self, project_id: int) -> list[FeatureChange]:
        """Newest first."""
        ...

    def project_of(self, change_id: int) -> int | None: ...

    def get(self, change_id: int, *, lock: bool = False) -> FeatureChange | None: ...

    def add(self, change: FeatureChange) -> FeatureChange: ...

    def save(self, change: FeatureChange) -> FeatureChange:
        """Writes the decision. Refuses to change a decided row (the domain already did)."""
        ...

    def seen(self, account_id: int, change_ids: list[int]) -> set[int]:
        """The changes this person has opened (``seen_by``)."""
        ...

    def mark_seen(self, change_id: int, account_id: int, at: datetime) -> None:
        """Opening twice keeps the first time."""
        ...
