"""The container's account deactivate / activate / delete wiring (NN-48, #191),
and the profile picture sync.
Kept out of ``container.py`` for its 500-line limit; ``Container`` inherits
it, so tests swap these adapters with ``override_container()``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from django.conf import settings

from nextnode.application.accounts.avatar import AvatarStore, ProfileImages, SyncAvatar
from nextnode.application.accounts.lifecycle import AccountLifecycle, AccountLifecycleDeps
from nextnode.application.accounts.lifecycle_ports import (
    AccountLifecycleStore,
    AccountStatuses,
    AccountTies,
    IdentityProvider,
    PendingItems,
)
from nextnode.infrastructure.auth.clerk_users import ClerkUserAdmin, UnconfiguredUserAdmin
from nextnode.infrastructure.persistence.account_lifecycle import (
    DjangoAccountLifecycleStore,
    DjangoAccountStatuses,
    DjangoAccountTies,
    DjangoPendingItems,
)
from nextnode.infrastructure.persistence.avatars import DjangoAvatarStore


def _identity() -> ClerkUserAdmin | UnconfiguredUserAdmin:
    clerk = settings.ENV.clerk
    return ClerkUserAdmin(clerk.secret_key) if clerk and clerk.secret_key else UnconfiguredUserAdmin()


@dataclass(frozen=True, kw_only=True)
class AccountLifecycleWiring:
    account_statuses: AccountStatuses = field(default_factory=DjangoAccountStatuses)
    account_lifecycle_store: AccountLifecycleStore = field(default_factory=DjangoAccountLifecycleStore)
    account_ties: AccountTies = field(default_factory=DjangoAccountTies)
    pending_items: PendingItems = field(default_factory=DjangoPendingItems)
    identity_provider: IdentityProvider = field(default_factory=_identity)
    profile_images: ProfileImages = field(default_factory=_identity)  # Clerk does both
    avatar_store: AvatarStore = field(default_factory=DjangoAvatarStore)

    @property
    def sync_avatar(self) -> SyncAvatar:
        return SyncAvatar(self.profile_images, self.avatar_store)

    @property
    def account_lifecycle(self) -> AccountLifecycle:
        c: Any = self  # the Container, which holds the shared adapters below
        return AccountLifecycle(
            AccountLifecycleDeps(
                accounts=c.accounts,
                store=self.account_lifecycle_store,
                ties=self.account_ties,
                pending=self.pending_items,
                identity=self.identity_provider,
                memberships=c.memberships,
                projects=c.projects,
                checks=c.activity_checks,
                certificates=c.certificates,
                storage=c.file_storage,
                notifications=c.notifications,
                events=c.conversation_events,
                clock=c.clock,
                uow=c.uow,
            )
        )
