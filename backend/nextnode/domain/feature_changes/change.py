"""Feature changes after signing (NN-46, #189; stakeholder Q5).

Once the client has accepted the Team Lead's offer, the client may ask to add
or remove a requirement. Each request is a ``FeatureChange``: proposed by the
project's client, decided once by the Team Lead (accepted, or declined with a
reason) and never edited after that.

Accepting records the Lead's agreement only. The revised offer it leads to is
**Planned** (Team Lead decision, 5 Dec 2026): the signed offer, its milestones
and its payments do not change here.

Only projects still being built take changes; paid fixes after a project is
finished are Jobs (NN-52), not feature changes (Team Lead, 28 Nov 2026).
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime
from enum import StrEnum

from nextnode.domain.errors import ConflictError, ForbiddenError, InvalidStateTransitionError, ValidationError
from nextnode.domain.projects import Project, ProjectStatus

TEXT_MIN = 5
TEXT_MAX = 1000
REASON_MAX = 500

# Signed (the client accepted an offer) and not yet finished, cancelled or archived.
OPEN_STATUSES = (ProjectStatus.ASSIGNED, ProjectStatus.IN_PROGRESS)


class FeatureChangeKind(StrEnum):
    ADD = "add"
    REMOVE = "remove"


class FeatureChangeStatus(StrEnum):
    PROPOSED = "proposed"
    ACCEPTED = "accepted"
    DECLINED = "declined"


def _clean(text: str) -> str:
    return " ".join(text.split())


def ensure_takes_changes(project: Project) -> None:
    """Refuses projects without a signed offer and projects that are no longer being built."""
    if not project.is_client_project:
        raise ConflictError("Feature changes are for client projects.")
    if project.status in (ProjectStatus.POSTED, ProjectStatus.OFFER_SENT):
        raise ConflictError("You can ask for feature changes once you've accepted the Team Lead's offer.")
    if project.status not in OPEN_STATUSES:
        raise ConflictError(
            "This project is no longer being built, so it can't take feature changes. "
            "For paid fixes after a project is finished, post a Job."
        )


@dataclass(frozen=True)
class FeatureChange:
    id: int | None
    project_id: int
    kind: FeatureChangeKind
    text: str
    proposed_by_account_id: int  # the project's client
    created_at: datetime
    status: FeatureChangeStatus = FeatureChangeStatus.PROPOSED
    decided_by_account_id: int | None = None  # the Team Lead
    decided_at: datetime | None = None
    decline_reason: str | None = None

    @classmethod
    def propose(
        cls, project: Project, actor_id: int, kind: FeatureChangeKind, text: str, at: datetime
    ) -> FeatureChange:
        assert project.id is not None
        if actor_id != project.owner_account_id:
            raise ForbiddenError("Only the project's client can ask for feature changes.")
        ensure_takes_changes(project)
        cleaned = _clean(text)
        if not TEXT_MIN <= len(cleaned) <= TEXT_MAX:
            raise ValidationError(
                "Describe the change in a sentence or two.",
                {"text": [f"Use {TEXT_MIN} to {TEXT_MAX:,} characters."]},
            )
        return cls(None, project.id, kind, cleaned, actor_id, at)

    @property
    def is_open(self) -> bool:
        return self.status is FeatureChangeStatus.PROPOSED

    def _decide(self, project: Project, lead_account_id: int | None, actor_id: int) -> None:
        if lead_account_id is None or actor_id != lead_account_id:
            raise ForbiddenError("Only the Team Lead can accept or decline a feature change.")
        if not self.is_open:
            raise InvalidStateTransitionError(f"This change was already {self.status}; it can't be changed.")
        ensure_takes_changes(project)

    def accept(
        self, project: Project, lead_account_id: int | None, actor_id: int, at: datetime
    ) -> FeatureChange:
        self._decide(project, lead_account_id, actor_id)
        return replace(
            self, status=FeatureChangeStatus.ACCEPTED, decided_by_account_id=actor_id, decided_at=at
        )

    def decline(
        self, project: Project, lead_account_id: int | None, actor_id: int, reason: str, at: datetime
    ) -> FeatureChange:
        self._decide(project, lead_account_id, actor_id)
        text = _clean(reason)
        if not text:
            raise ValidationError(
                "Tell the client why, so they can decide what to do next.",
                {"reason": ["Say why you're declining."]},
            )
        if len(text) > REASON_MAX:
            raise ValidationError(
                f"Keep the reason to {REASON_MAX} characters.",
                {"reason": [f"Up to {REASON_MAX} characters."]},
            )
        return replace(
            self,
            status=FeatureChangeStatus.DECLINED,
            decided_by_account_id=actor_id,
            decided_at=at,
            decline_reason=text,
        )
