"""What the Features tab (NN-46, #189) receives. Plain, JSON-safe values."""

from __future__ import annotations

from dataclasses import dataclass

from nextnode.domain.feature_changes import FeatureChange, FeatureChangeStatus


@dataclass(frozen=True)
class FeatureChangeView:
    id: int
    project_id: int
    kind: str  # add | remove
    text: str
    status: str  # proposed | accepted | declined
    proposed_by_name: str
    created_at: str
    decided_by_name: str | None
    decided_at: str | None
    decline_reason: str | None
    # "planned" once accepted: the revised offer is not built yet and must be labelled Planned.
    revised_offer: str | None
    is_new: bool  # the viewer hasn't opened it yet

    @classmethod
    def of(cls, change: FeatureChange, names: dict[int, str], seen: set[int]) -> FeatureChangeView:
        assert change.id is not None
        decider = change.decided_by_account_id
        return cls(
            id=change.id,
            project_id=change.project_id,
            kind=change.kind.value,
            text=change.text,
            status=change.status.value,
            proposed_by_name=names.get(change.proposed_by_account_id, "NextNode User"),
            created_at=change.created_at.isoformat(),
            decided_by_name=names.get(decider, "NextNode User") if decider is not None else None,
            decided_at=change.decided_at.isoformat() if change.decided_at else None,
            decline_reason=change.decline_reason,
            revised_offer="planned" if change.status is FeatureChangeStatus.ACCEPTED else None,
            is_new=change.id not in seen,
        )


@dataclass(frozen=True)
class FeatureBoardView:
    project_id: int
    viewer_role: str  # client | lead | member
    takes_changes: bool  # signed and still being built
    closed_message: str | None  # why it doesn't, in the viewer's words
    can_propose: bool  # the client, while the project takes changes
    can_decide: bool  # the Team Lead, while the project takes changes
    new_count: int
    changes: list[FeatureChangeView]
