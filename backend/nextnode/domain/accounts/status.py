"""Account status (A0, #174; NN-48, #191; stakeholder Q6, Phase 3 decisions).

``inactive`` (deactivated by its owner) and ``deleted`` accounts are left out of
every listing other people browse: the developer directory, the open-projects
feed and suggestions. An inactive account can be activated again by signing
in; a deleted one cannot. A deleted account's kept records (messages,
payments, offers, agreements) name the person ``DELETED_ACCOUNT_NAME``.

NN-48 renamed the A0 state ``paused`` to ``inactive`` (decision, 3 Dec 2026).
"""

from __future__ import annotations

from enum import StrEnum

from nextnode.domain.errors import AccessReason, ConflictError

DELETED_ACCOUNT_NAME = "NextNode User"


class AccountStatus(StrEnum):
    ACTIVE = "active"
    INACTIVE = "inactive"  # deactivated by its owner; activated again on sign-in (NN-48)
    DELETED = "deleted"


def is_visible(status: AccountStatus) -> bool:
    """Whether other people may find this account in a listing."""
    return status is AccountStatus.ACTIVE


def lost_access_reason(status: AccountStatus) -> AccessReason | None:
    """The reason a ``FORBIDDEN`` answer gives when the other account is gone."""
    if status is AccountStatus.INACTIVE:
        return AccessReason.ACCOUNT_INACTIVE
    if status is AccountStatus.DELETED:
        return AccessReason.ACCOUNT_DELETED
    return None


def deactivated(status: AccountStatus) -> AccountStatus:
    """Only an active account can be deactivated."""
    if status is not AccountStatus.ACTIVE:
        raise ConflictError("Your account is already deactivated.")
    return AccountStatus.INACTIVE


def activated(status: AccountStatus) -> AccountStatus:
    """Only a deactivated account can be activated; a deleted one is gone."""
    if status is AccountStatus.DELETED:
        raise ConflictError("This account was deleted and can't be activated.")
    if status is AccountStatus.ACTIVE:
        raise ConflictError("Your account is already active.")
    return AccountStatus.ACTIVE


def deleted(status: AccountStatus) -> AccountStatus:
    """Active and deactivated accounts can be deleted; deleting twice is refused."""
    if status is AccountStatus.DELETED:
        raise ConflictError("This account has already been deleted.")
    return AccountStatus.DELETED
