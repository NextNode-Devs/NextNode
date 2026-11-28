"""What Lead and member replacement (A10, #184) needs to store and read."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from nextnode.domain.errors import AccessReason


@dataclass(frozen=True)
class Seat:
    """A seat on the team, current or ended."""

    account_id: int
    display_name: str
    role: str  # lead | member
    state: str  # active | left | removed | lead_replaced
    skills: tuple[str, ...]
    joined_at: datetime
    ended_at: datetime | None
    ended_by_name: str | None


@dataclass(frozen=True)
class FormerSeat:
    """A project someone was on and no longer is: for the dashboard and the
    "You no longer have access" screen."""

    project_id: int
    kind: str
    status: str
    title: str
    role: str  # lead | member
    reason: AccessReason
    ended_at: datetime
    by_name: str | None


@dataclass(frozen=True)
class LeadProposal:
    project_id: int
    candidate_account_id: int
    proposed_by_account_id: int
    outgoing_lead_account_id: int | None
    proposed_at: datetime
    status: str = "pending"  # pending | approved | declined
    decided_at: datetime | None = None
    id: int | None = None


class MembershipStore(Protocol):
    def end(self, project_id: int, account_id: int, state: str, at: datetime, by: int | None) -> None:
        """Ends a current membership: ``left``, ``removed`` or ``lead_replaced``."""
        ...

    def make_lead(self, project_id: int, account_id: int) -> None: ...

    def seats(self, project_id: int) -> list[Seat]:
        """Current seats first (Lead, then members by joining), then ended ones, newest first."""
        ...

    def former(self, account_id: int) -> list[FormerSeat]:
        """Every project the person was on and isn't now (the latest end per project)."""
        ...


class ProposalStore(Protocol):
    def add(self, proposal: LeadProposal) -> LeadProposal: ...

    def save(self, proposal: LeadProposal) -> None: ...

    def get(self, proposal_id: int) -> LeadProposal | None: ...

    def latest(self, project_id: int) -> LeadProposal | None: ...


class SignatureStore(Protocol):
    def signed_at(self, proposal_id: int) -> datetime | None: ...

    def add(self, offer_id: int, lead_id: int, proposal_id: int, at: datetime) -> None: ...


class WorkspaceRoster(Protocol):
    def sync(self, project_id: int, account_ids: list[int]) -> None:
        """The team's workspace chat has exactly these people (history stays)."""
        ...


class LeadActivity(Protocol):
    def last_active_at(self, project_id: int) -> datetime | None: ...
