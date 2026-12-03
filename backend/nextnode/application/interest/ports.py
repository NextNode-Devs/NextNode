"""What interest requests and handover (NN-43, #186) need to store and change.
Django adapters implement them; tests use in-memory fakes."""

from __future__ import annotations

from typing import Protocol
from uuid import UUID

from nextnode.domain.interest import Handover, InterestRequest
from nextnode.domain.projects import Project


class InterestStore(Protocol):
    def add(self, request: InterestRequest) -> InterestRequest:
        """Stores a new request. Raises ``ConflictError`` when the client already
        has a live (pending or accepted) one for this project."""
        ...

    def get(self, interest_id: int) -> InterestRequest | None: ...

    def get_for_update(self, interest_id: int) -> InterestRequest | None:
        """Locks the request until the transaction ends."""
        ...

    def save(self, request: InterestRequest) -> None: ...

    def live_for(self, project_id: int, client_account_id: int) -> InterestRequest | None:
        """The client's pending or accepted request for this project, if any."""
        ...

    def for_project(self, project_id: int) -> list[InterestRequest]:
        """Newest first."""
        ...


class HandoverStore(Protocol):
    def add(self, handover: Handover) -> Handover:
        """Raises ``ConflictError`` when the project already has one on offer."""
        ...

    def get(self, handover_id: int) -> Handover | None: ...

    def get_for_update(self, handover_id: int) -> Handover | None: ...

    def save(self, handover: Handover) -> None: ...

    def latest_for_interest(self, interest_id: int) -> Handover | None: ...

    def offered_for(self, project_id: int) -> Handover | None: ...


class ProjectOwnership(Protocol):
    def hand_over(self, project: Project) -> None:
        """Stores ``Project.hand_over_to``: kind, owner, budget and status together."""
        ...


class ConversationMembers(Protocol):
    def add(self, conversation_id: UUID, account_id: int) -> None:
        """Adds a participant to a conversation (the Team Lead, NN-43). Messages stay."""
        ...
