"""Interest requests and project handover (NN-43, #186; Stakeholder Meeting 2, Q1).

A client who likes a developer-created project sends an **interest request** to
one developer on its team. Once that developer accepts, the two talk in a
private conversation; a developer who isn't the Team Lead can bring the Lead in.
When they agree, **only the Team Lead** offers a **handover** at the agreed
price. The client accepts it and the project becomes a client project (NN-45
continues from there), with the same team and the Lead still leading.

States:
- interest: ``pending -> accepted | declined``
- handover: ``offered -> accepted | declined | withdrawn``
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime
from enum import StrEnum
from uuid import UUID

from nextnode.domain.errors import ConflictError, ForbiddenError, InvalidStateTransitionError, ValidationError
from nextnode.domain.projects import Project, ProjectKind, Team
from nextnode.domain.projects.budget import ensure_meets_minimum_budget, format_cad
from nextnode.domain.projects.project import MAX_BUDGET

MESSAGE_MAX = 1000


class InterestStatus(StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"


class HandoverStatus(StrEnum):
    OFFERED = "offered"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    WITHDRAWN = "withdrawn"


def ensure_open_developer_project(project: Project) -> None:
    """Only a developer's own project that is still running can draw interest or be handed over."""
    if project.kind is not ProjectKind.DEVELOPER:
        raise ConflictError("Only a developer's own project can be bought or handed over.")
    if not project.is_open:
        raise ConflictError(f"This project is {project.status} and can't be handed over any more.")


@dataclass(frozen=True)
class InterestRequest:
    id: int | None
    project_id: int
    client_account_id: int
    developer_account_id: int  # the developer the client wrote to
    message: str
    status: InterestStatus = InterestStatus.PENDING
    lead_requested: bool = False  # the developer brought the Team Lead into the conversation
    conversation_id: UUID | None = None
    created_at: datetime | None = None
    decided_at: datetime | None = None

    @classmethod
    def send(
        cls, project: Project, team: Team, client_account_id: int, developer_account_id: int, message: str
    ) -> InterestRequest:
        ensure_open_developer_project(project)
        assert project.id is not None
        if not (team.is_lead(developer_account_id) or team.is_member(developer_account_id)):
            raise ValidationError(
                "Choose someone on this project's team.",
                {"developer_account_id": ["Choose someone on this project's team."]},
            )
        text = message.strip()
        if not text:
            raise ValidationError("Write a message first.", {"message": ["Write a message first."]})
        if len(text) > MESSAGE_MAX:
            raise ValidationError(
                f"Messages can be up to {MESSAGE_MAX:,} characters.",
                {"message": [f"Up to {MESSAGE_MAX:,} characters."]},
            )
        return cls(None, project.id, client_account_id, developer_account_id, text)

    @property
    def is_live(self) -> bool:
        """Pending or accepted: the client can't send another one for the same project."""
        return self.status is not InterestStatus.DECLINED

    def _decide(self, actor_id: int, target: InterestStatus, at: datetime) -> InterestRequest:
        if actor_id != self.developer_account_id:
            raise ForbiddenError("Only the developer this request was sent to can answer it.")
        if self.status is not InterestStatus.PENDING:
            raise InvalidStateTransitionError(f"This request was already {self.status}.")
        return replace(self, status=target, decided_at=at)

    def accept(self, actor_id: int, conversation_id: UUID, at: datetime) -> InterestRequest:
        return replace(self._decide(actor_id, InterestStatus.ACCEPTED, at), conversation_id=conversation_id)

    def decline(self, actor_id: int, at: datetime) -> InterestRequest:
        return self._decide(actor_id, InterestStatus.DECLINED, at)

    def request_lead(self, actor_id: int, team: Team) -> InterestRequest:
        """The developer adds the Team Lead to the conversation, once."""
        if actor_id != self.developer_account_id:
            raise ForbiddenError("Only the developer in this conversation can bring in the Team Lead.")
        if self.status is not InterestStatus.ACCEPTED:
            raise InvalidStateTransitionError("Accept the request first.")
        if team.is_lead(self.developer_account_id):
            raise ConflictError("You are the Team Lead, so you are already in this conversation.")
        if self.lead_requested:
            raise ConflictError("The Team Lead is already in this conversation.")
        return replace(self, lead_requested=True)

    def lead_is_in(self, team: Team) -> bool:
        return team.is_lead(self.developer_account_id) or self.lead_requested


@dataclass(frozen=True)
class Handover:
    id: int | None
    project_id: int
    interest_id: int
    lead_account_id: int
    client_account_id: int
    price_cents: int  # what the Lead and the client agreed; it becomes the project's budget
    status: HandoverStatus = HandoverStatus.OFFERED
    offered_at: datetime | None = None
    decided_at: datetime | None = None

    @classmethod
    def offer(
        cls,
        project: Project,
        team: Team,
        interest: InterestRequest,
        actor_id: int,
        price_cents: int,
        at: datetime,
    ) -> Handover:
        ensure_open_developer_project(project)
        assert project.id is not None and interest.id is not None
        if not team.is_lead(actor_id):
            raise ForbiddenError("Only the Team Lead can hand this project over.")
        if interest.project_id != project.id or interest.status is not InterestStatus.ACCEPTED:
            raise ConflictError("Hand over only after accepting this client's request.")
        if not interest.lead_is_in(team):
            raise ConflictError("Join the conversation first: ask the developer to bring you in.")
        ensure_meets_minimum_budget(price_cents, field="price_cents")
        if price_cents > MAX_BUDGET:
            raise ValidationError(
                f"Prices above {format_cad(MAX_BUDGET)} aren't accepted.",
                {"price_cents": [f"Must be at most {format_cad(MAX_BUDGET)}."]},
            )
        return cls(
            None, project.id, interest.id, actor_id, interest.client_account_id, price_cents, offered_at=at
        )

    def _end(self, target: HandoverStatus, at: datetime) -> Handover:
        if self.status is not HandoverStatus.OFFERED:
            raise InvalidStateTransitionError(f"This handover was already {self.status}.")
        return replace(self, status=target, decided_at=at)

    def accept(self, actor_id: int, at: datetime) -> Handover:
        if actor_id != self.client_account_id:
            raise ForbiddenError("Only the client this project was offered to can accept it.")
        return self._end(HandoverStatus.ACCEPTED, at)

    def decline(self, actor_id: int, at: datetime) -> Handover:
        if actor_id != self.client_account_id:
            raise ForbiddenError("Only the client this project was offered to can decline it.")
        return self._end(HandoverStatus.DECLINED, at)

    def withdraw(self, actor_id: int, at: datetime) -> Handover:
        if actor_id != self.lead_account_id:
            raise ForbiddenError("Only the Team Lead who offered it can withdraw it.")
        return self._end(HandoverStatus.WITHDRAWN, at)
