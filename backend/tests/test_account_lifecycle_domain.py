"""The account status rules behind deactivate, activate and delete (NN-48, #191)."""

import pytest

from nextnode.domain.accounts import AccountStatus
from nextnode.domain.accounts.status import activated, deactivated, deleted, lost_access_reason
from nextnode.domain.errors import AccessReason, ConflictError

ACTIVE, INACTIVE, DELETED = AccountStatus.ACTIVE, AccountStatus.INACTIVE, AccountStatus.DELETED


def test_an_active_account_can_be_deactivated_and_activated_again():
    assert deactivated(ACTIVE) is INACTIVE
    assert activated(INACTIVE) is ACTIVE


def test_only_an_active_account_can_be_deactivated():
    for status in (INACTIVE, DELETED):
        with pytest.raises(ConflictError):
            deactivated(status)


def test_a_deleted_account_never_comes_back():
    with pytest.raises(ConflictError, match="can't be activated"):
        activated(DELETED)
    with pytest.raises(ConflictError):
        deleted(DELETED)


def test_activating_an_active_account_is_refused():
    with pytest.raises(ConflictError):
        activated(ACTIVE)


def test_active_and_deactivated_accounts_can_be_deleted():
    assert deleted(ACTIVE) is DELETED
    assert deleted(INACTIVE) is DELETED


def test_each_gone_status_names_its_lost_access_reason():
    assert lost_access_reason(ACTIVE) is None
    assert lost_access_reason(INACTIVE) is AccessReason.ACCOUNT_INACTIVE
    assert lost_access_reason(DELETED) is AccessReason.ACCOUNT_DELETED
