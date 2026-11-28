"""What finishing a client project (A7, #181) needs to store and read."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from nextnode.domain.accounts import SkillName


@dataclass(frozen=True)
class FinalApproval:
    project_id: int
    approved_by_account_id: int
    approved_at: datetime
    final_payment_cents: int


@dataclass(frozen=True)
class ShippedRecord:
    project_id: int
    title: str
    summary: str
    role: str  # lead | member
    tech_stack: tuple[SkillName, ...]
    shipped_at: datetime
    confidential: bool  # read live from the project


class ClosingStore(Protocol):
    def final_approval(self, project_id: int) -> FinalApproval | None: ...

    def add_final_approval(self, approval: FinalApproval) -> None: ...

    def add_shipped(self, project_id: int, roles: dict[int, str], at: datetime) -> None:
        """One portfolio entry per team member (``account id -> lead | member``)."""
        ...

    def shipped_for(self, account_id: int) -> list[ShippedRecord]:
        """Newest first, confidential ones included (the use case filters)."""
        ...
