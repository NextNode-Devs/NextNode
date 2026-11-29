"""What ratings (A8, #182) need to store and read."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from nextnode.domain.ratings import Rating


@dataclass(frozen=True)
class Stat:
    average: float | None  # one decimal; None with no ratings
    count: int


@dataclass(frozen=True)
class Reference:
    id: int
    member_account_id: int
    lead_name: str
    project_title: str
    body: str
    written_at: datetime


class RatingStore(Protocol):
    def for_project(self, project_id: int) -> list[Rating]: ...

    def add_many(self, ratings: list[Rating]) -> None:
        """All or none; a rating already sent raises ``RatingSentError``."""
        ...

    def summary(self, account_id: int) -> tuple[Stat, Stat]:
        """(from clients, from Team Leads). The client's team rating counts for
        each member of that team."""
        ...

    def references(self, account_id: int) -> list[Reference]:
        """Team Lead comments on this member, newest first."""
        ...
