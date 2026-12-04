"""Ports for deactivating, activating and deleting an account (NN-48, #191).
Infrastructure implements them; the use cases are in ``lifecycle.py``."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from nextnode.domain.accounts import AccountStatus
from nextnode.domain.errors import DomainError


@dataclass(frozen=True)
class ProjectRef:
    project_id: int
    title: str
    role: str  # client | lead | assistant_lead | member


class AccountStatuses(Protocol):
    def statuses(self, account_ids: list[int]) -> dict[int, AccountStatus]:
        """Each known account's status; unknown ids are left out."""
        ...


class AccountLifecycleStore(Protocol):
    def set_status(self, account_id: int, status: AccountStatus) -> None: ...

    def erase(self, account_id: int) -> None:
        """Removes the profile, portfolio, skills, certificates (rows only) and
        notifications, renames the account ``DELETED_ACCOUNT_NAME`` and marks it
        deleted. Messages, payments, offers and signatures stay."""
        ...


class AccountTies(Protocol):
    def unfinished_client_projects(self, account_id: int) -> list[ProjectRef]:
        """Client projects that block leaving: the person is the client of one with a
        hired Team Lead, or holds a seat on one, and it isn't Completed, Archived or
        Closed."""
        ...

    def led_developer_projects(self, account_id: int) -> list[ProjectRef]:
        """Open developer projects the person leads."""
        ...

    def seats(self, account_id: int) -> list[ProjectRef]:
        """Every team the person is on now (approved seat), any project kind."""
        ...


class PendingItems(Protocol):
    def close_for(self, account_id: int, reason: str, at: datetime) -> None:
        """Closes everything still waiting on the person: team applications and
        invitations, lead applications and invitations, "Interested" requests and
        handover offers, and the conversations that belong to them."""
        ...


class IdentityProvider(Protocol):
    def delete_user(self, clerk_user_id: str) -> None:
        """Deletes the sign-in (the Clerk user). Raises on failure, so the
        account's deletion is rolled back with it."""
        ...


class IdentityUnavailableError(DomainError):
    """The sign-in provider couldn't delete the user; nothing was deleted."""

    code = "IDENTITY_UNAVAILABLE"
