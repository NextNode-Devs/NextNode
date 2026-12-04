"""Whether other people can still reach an account (NN-48, #191).

Deactivated and deleted people can't be invited, applied to, sent a request
or written to in a one-to-one conversation, and their portfolio and projects
are closed to anyone outside their teams. The refusal is ``403 FORBIDDEN``
with ``details.reason`` ``account_inactive`` or ``account_deleted`` (A0).
"""

from __future__ import annotations

from collections.abc import Iterable

from nextnode.application.accounts.lifecycle_ports import AccountStatuses
from nextnode.domain.accounts import AccountStatus
from nextnode.domain.accounts.status import lost_access_reason
from nextnode.domain.errors import AccessReason, ForbiddenError

MESSAGES = {
    AccessReason.ACCOUNT_INACTIVE: "This person has deactivated their account, so they can't be contacted "
    "until they return.",
    AccessReason.ACCOUNT_DELETED: "This person deleted their account.",
}


def refusal(status: AccountStatus | None, message: str | None = None) -> ForbiddenError | None:
    reason = lost_access_reason(status) if status is not None else None
    return ForbiddenError(message or MESSAGES[reason], reason) if reason is not None else None


def ensure_reachable(statuses: AccountStatuses | None, account_ids: Iterable[int]) -> None:
    """Raises for the first deactivated or deleted account among ``account_ids``."""
    if statuses is None:
        return
    for status in statuses.statuses(sorted(set(account_ids))).values():
        error = refusal(status)
        if error is not None:
            raise error


def status_labels(statuses: AccountStatuses | None, account_ids: Iterable[int]) -> dict[int, str]:
    """``{account_id: "active" | "inactive" | "deleted"}`` for the screens' labels."""
    if statuses is None:
        return {}
    return {key: value.value for key, value in statuses.statuses(sorted(set(account_ids))).items()}


def _status_of(statuses: AccountStatuses | None, account_id: int) -> AccountStatus | None:
    return None if statuses is None else statuses.statuses([account_id]).get(account_id)


def ensure_profile_open(statuses: AccountStatuses | None, account_id: int) -> None:
    """A deactivated or deleted developer's portfolio and certificates are closed."""
    status = _status_of(statuses, account_id)
    error = refusal(
        status,
        "This developer has deactivated their account."
        if status is AccountStatus.INACTIVE
        else "This developer deleted their account.",
    )
    if error is not None:
        raise error


def ensure_project_open(statuses: AccountStatuses | None, owner_account_id: int) -> None:
    """A deactivated or deleted owner's project is open only to its team."""
    status = _status_of(statuses, owner_account_id)
    error = refusal(
        status,
        "This project isn't available: its owner has deactivated their account."
        if status is AccountStatus.INACTIVE
        else "This project isn't available: its owner deleted their account.",
    )
    if error is not None:
        raise error
