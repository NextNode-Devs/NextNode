"""Deletes a Clerk user (NN-48, #191) and reads a user's profile picture,
through Clerk's Backend API.

Uses the standard library's HTTP client, so no SDK is added. The secret key
(``CLERK_SECRET_KEY``) is read from the environment and never logged.
"""

from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request
from urllib.parse import quote

from nextnode.application.accounts.lifecycle_ports import IdentityUnavailableError

logger = logging.getLogger(__name__)

CLERK_API = "https://api.clerk.com/v1"
TIMEOUT_SECONDS = 10
FAILED = "We couldn't delete your sign-in just now, so nothing was deleted. Try again in a minute."
IMAGE_FAILED = "We couldn't reach the sign-in service to update your picture. Try again in a minute."


class ClerkUserAdmin:
    def __init__(self, secret_key: str, api_url: str = CLERK_API) -> None:
        self._secret_key = secret_key
        self._api_url = api_url.rstrip("/")

    def delete_user(self, clerk_user_id: str) -> None:
        request = urllib.request.Request(  # noqa: S310 (a fixed https URL)
            f"{self._api_url}/users/{quote(clerk_user_id, safe='')}",
            method="DELETE",
            headers={"Authorization": f"Bearer {self._secret_key}", "User-Agent": "nextnode-backend"},
        )
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS):  # noqa: S310
                return
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return  # already gone: the outcome we wanted
            logger.warning("Clerk refused to delete a user (HTTP %s)", error.code)
        except (urllib.error.URLError, TimeoutError) as error:
            logger.warning("Clerk could not be reached to delete a user: %s", type(error).__name__)
        raise IdentityUnavailableError(FAILED)

    def image_url(self, clerk_user_id: str) -> str | None:
        request = urllib.request.Request(  # noqa: S310 (a fixed https URL)
            f"{self._api_url}/users/{quote(clerk_user_id, safe='')}",
            headers={"Authorization": f"Bearer {self._secret_key}", "User-Agent": "nextnode-backend"},
        )
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310
                user = json.loads(response.read())
        except urllib.error.HTTPError as error:
            logger.warning("Clerk refused to read a user (HTTP %s)", error.code)
            raise IdentityUnavailableError(IMAGE_FAILED) from None
        except (urllib.error.URLError, TimeoutError, ValueError) as error:
            logger.warning("Clerk could not be reached to read a user: %s", type(error).__name__)
            raise IdentityUnavailableError(IMAGE_FAILED) from None
        # Clerk always sends an image_url (a generated one when nothing was uploaded); has_image says which.
        return user.get("image_url") if user.get("has_image") else None


class UnconfiguredUserAdmin:
    """No ``CLERK_SECRET_KEY``: deleting an account is refused, nothing changes."""

    def delete_user(self, clerk_user_id: str) -> None:
        raise IdentityUnavailableError(
            "Deleting accounts isn't set up on this server (CLERK_SECRET_KEY is missing)."
        )

    def image_url(self, clerk_user_id: str) -> str | None:
        raise IdentityUnavailableError(
            "Profile pictures aren't set up on this server (CLERK_SECRET_KEY is missing)."
        )
