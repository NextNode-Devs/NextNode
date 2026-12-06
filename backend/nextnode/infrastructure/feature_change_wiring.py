"""The container's feature-change wiring (NN-46, #189). Kept out of ``container.py``
for its 500-line limit; tests swap the store with
``override_container(feature_change_store=...)``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from nextnode.application.feature_changes.ports import FeatureChangeStore
from nextnode.application.feature_changes.use_cases import (
    AcceptFeatureChange,
    DeclineFeatureChange,
    FeatureChangeDeps,
    GetFeatureBoard,
    OpenFeatureChange,
    ProposeFeatureChange,
)
from nextnode.infrastructure.persistence.feature_changes import DjangoFeatureChangeStore


@dataclass(frozen=True, kw_only=True)
class FeatureChangeWiring:
    feature_change_store: FeatureChangeStore = field(default_factory=DjangoFeatureChangeStore)

    @property
    def _feature_change_deps(self) -> FeatureChangeDeps:
        c: Any = self  # the Container
        return FeatureChangeDeps(
            projects=c.projects,
            store=self.feature_change_store,
            names=c.account_names,
            notifications=c.notifications,
            clock=c.clock,
            uow=c.uow,
        )

    @property
    def get_feature_board(self) -> GetFeatureBoard:
        return GetFeatureBoard(self._feature_change_deps)

    @property
    def propose_feature_change(self) -> ProposeFeatureChange:
        return ProposeFeatureChange(self._feature_change_deps)

    @property
    def accept_feature_change(self) -> AcceptFeatureChange:
        return AcceptFeatureChange(self._feature_change_deps)

    @property
    def decline_feature_change(self) -> DeclineFeatureChange:
        return DeclineFeatureChange(self._feature_change_deps)

    @property
    def open_feature_change(self) -> OpenFeatureChange:
        return OpenFeatureChange(self._feature_change_deps)
