"""The API's default permission (NN-48, #191).

Signed-out callers get ``401`` as before; the API never redirects. A signed-in
account that is deactivated or deleted gets ``403 FORBIDDEN`` with
``details.reason`` (``account_inactive`` / ``account_deleted``) everywhere
except the views that set ``permission_classes = (SignedIn,)``: who am I
(``/api/me/``) and activating the account.
"""

from typing import Any

from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request

from nextnode.domain.accounts.status import lost_access_reason
from nextnode.domain.errors import ForbiddenError

INACTIVE = "Your account is deactivated. Activate it to use NextNode again."
DELETED = "This account was deleted."


class SignedIn(IsAuthenticated):
    """A valid session, whatever the account's status."""


class ActiveAccount(IsAuthenticated):
    """A valid session whose account (if onboarded) is active."""

    def has_permission(self, request: Request, view: Any) -> bool:  # APIView (importing it is circular)
        if not super().has_permission(request, view):
            return False
        status = request.user.actor.account_status
        reason = lost_access_reason(status) if status is not None else None
        if reason is not None:
            raise ForbiddenError(INACTIVE if reason.value == "account_inactive" else DELETED, reason)
        return True
