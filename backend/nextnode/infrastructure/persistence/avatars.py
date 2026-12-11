"""Django adapter for ``AvatarStore``."""

from nextnode.infrastructure.persistence.models import AccountModel


class DjangoAvatarStore:
    def set_avatar(self, account_id: int, url: str) -> None:
        AccountModel.objects.filter(pk=account_id).update(avatar_url=url)
