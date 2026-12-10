"""Profile pictures. The picture itself lives with the sign-in provider (Clerk),
which the user uploads to from the settings page; NextNode keeps only its
address, read from Clerk's own API, so nobody can point their picture at an
arbitrary URL."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

from nextnode.application.ports import Actor
from nextnode.domain.errors import ForbiddenError

AVATAR_URL_MAX = 500
NOT_SET_UP = "Finish setting up your account first."


class ProfileImages(Protocol):
    def image_url(self, clerk_user_id: str) -> str | None:
        """The user's uploaded picture, or ``None`` when they have none. Raises
        ``IdentityUnavailableError`` when the provider can't be asked."""
        ...


class AvatarStore(Protocol):
    def set_avatar(self, account_id: int, url: str) -> None:
        """``""`` means no picture."""
        ...


@dataclass(frozen=True)
class AvatarView:
    avatar_url: str | None


def usable(url: str | None) -> str:
    """Only an https address of sensible length is kept; anything else counts as no picture."""
    if not url or not url.startswith("https://") or len(url) > AVATAR_URL_MAX:
        return ""
    return "" if any(c.isspace() for c in url) else url


class SyncAvatar:
    """Called after the user uploads or removes their picture: copies its current address."""

    def __init__(self, images: ProfileImages, store: AvatarStore) -> None:
        self._images = images
        self._store = store

    def execute(self, actor: Actor) -> AvatarView:
        if actor.account_id is None:
            raise ForbiddenError(NOT_SET_UP)
        url = usable(self._images.image_url(actor.clerk_user_id))
        self._store.set_avatar(actor.account_id, url)
        return AvatarView(url or None)
