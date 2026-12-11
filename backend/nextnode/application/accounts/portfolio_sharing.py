"""Portfolio share links (Q4).

The developer reads, makes and revokes the link to their own portfolio; anyone
holding a live link reads the public part of that portfolio, signed in or not.
Ownership is always the signed-in actor's own account: no id comes from the
request, so nobody can manage someone else's link.
"""

from __future__ import annotations

import secrets
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from nextnode.application.access import AccessPolicy, ResourceRef
from nextnode.application.accounts.dto import SkillView
from nextnode.application.accounts.lifecycle_ports import AccountStatuses
from nextnode.application.accounts.portfolio import NO_PORTFOLIO, ExperienceView, ProjectLinkView
from nextnode.application.accounts.ports import PortfolioRepository, UnitOfWork
from nextnode.application.accounts.reachability import ensure_profile_open
from nextnode.application.conversations.ports import Clock
from nextnode.application.ports import Actor
from nextnode.domain.accounts.portfolio_share import PortfolioShareLink, looks_like_token
from nextnode.domain.errors import DomainError, ForbiddenError, NotFoundError

LINK_NOT_FOUND = "This portfolio link doesn't work. It may have been turned off or replaced by a newer link."
NOT_SET_UP = "Finish setting up your account first."


class PortfolioShareLinkRepository(Protocol):
    def add(self, link: PortfolioShareLink) -> PortfolioShareLink: ...

    def save(self, link: PortfolioShareLink) -> None: ...

    def live_for_account(self, account_id: int) -> list[PortfolioShareLink]:
        """Links not revoked, locked for update (call inside ``uow.atomic()``)."""
        ...

    def live_by_token(self, token: str) -> PortfolioShareLink | None:
        """Only a link that hasn't been revoked."""
        ...


@dataclass(frozen=True)
class ShareLinkStatusView:
    """The owner's view. Both fields are null when no link is live. The
    frontend builds the page URL from ``token``."""

    token: str | None
    created_at: str | None


@dataclass(frozen=True)
class PublicPortfolioView:
    """What anyone with the link sees. An allow-list on purpose: a field added
    to ``PortfolioView`` later does not appear here until someone adds it.
    Never: email, account id, resume link, certificates, ratings, comments."""

    display_name: str
    avatar_url: str | None
    headline: str
    bio: str
    github_username: str | None
    github_url: str | None
    skills: list[SkillView]
    projects: list[ProjectLinkView]
    is_available: bool
    location: str
    linkedin_url: str | None
    website_url: str | None
    experience: list[ExperienceView]


def new_token() -> str:
    return secrets.token_urlsafe(32)  # 256 random bits


class PortfolioSharing:
    def __init__(
        self,
        portfolios: PortfolioRepository,
        links: PortfolioShareLinkRepository,
        policy: AccessPolicy,
        uow: UnitOfWork,
        clock: Clock,
        statuses: AccountStatuses | None = None,
        make_token: Callable[[], str] = new_token,
    ) -> None:
        self._portfolios = portfolios
        self._links = links
        self._policy = policy
        self._uow = uow
        self._clock = clock
        self._statuses = statuses
        self._make_token = make_token

    # --- the developer ------------------------------------------------------------------

    def status(self, actor: Actor) -> ShareLinkStatusView:
        account_id = self._owner(actor)
        with self._uow.atomic():
            live = self._links.live_for_account(account_id)
        return self._view(live[0]) if live else ShareLinkStatusView(None, None)

    def create(self, actor: Actor) -> ShareLinkStatusView:
        """A new link stops the old one, so the developer has one live link."""
        account_id = self._owner(actor)
        with self._uow.atomic():
            now = self._clock.now()
            link = PortfolioShareLink.create(account_id, self._make_token(), now)
            self._revoke_live(account_id, now)
            self._links.add(link)
        return self._view(link)

    def revoke(self, actor: Actor) -> ShareLinkStatusView:
        account_id = self._owner(actor)
        with self._uow.atomic():
            self._revoke_live(account_id, self._clock.now())
        return ShareLinkStatusView(None, None)

    # --- whoever holds the link -----------------------------------------------------------

    def public(self, token: str) -> PublicPortfolioView:
        """Unknown, revoked and closed-account links all answer the same 404,
        so the answer never says which tokens once existed."""
        if not looks_like_token(token):
            raise NotFoundError(LINK_NOT_FOUND)
        link = self._links.live_by_token(token)
        if link is None:
            raise NotFoundError(LINK_NOT_FOUND)
        found = self._portfolios.get(link.account_id)
        if found is None:
            raise NotFoundError(LINK_NOT_FOUND)
        try:
            ensure_profile_open(self._statuses, link.account_id)  # NN-48: deactivated or deleted
        except DomainError as closed:
            raise NotFoundError(LINK_NOT_FOUND) from closed
        profile = found.portfolio.profile
        username = profile.github_username
        return PublicPortfolioView(
            display_name=found.display_name,
            avatar_url=found.avatar_url or None,
            headline=profile.headline,
            bio=profile.bio,
            github_username=username,
            github_url=f"https://github.com/{username}" if username else None,
            skills=[SkillView.of(skill) for skill in profile.skills],
            projects=[ProjectLinkView.of(p) for p in found.portfolio.projects],
            is_available=found.portfolio.is_available,
            location=found.portfolio.location,
            linkedin_url=found.portfolio.linkedin_url,
            website_url=found.portfolio.website_url,
            experience=[ExperienceView.of(e) for e in found.portfolio.experience],
        )

    # --- helpers --------------------------------------------------------------------------

    def _owner(self, actor: Actor) -> int:
        """The actor's own account, if it is a developer with a portfolio."""
        account_id = actor.account_id
        if account_id is None:
            raise ForbiddenError(NOT_SET_UP)
        self._policy.check(actor, "edit", ResourceRef("portfolio", account_id))
        if self._portfolios.get(account_id) is None:
            raise ForbiddenError(NO_PORTFOLIO)
        return account_id

    def _revoke_live(self, account_id: int, now: datetime) -> None:
        for live in self._links.live_for_account(account_id):
            self._links.save(live.revoke(now))

    @staticmethod
    def _view(link: PortfolioShareLink) -> ShareLinkStatusView:
        return ShareLinkStatusView(token=link.token, created_at=link.created_at.isoformat())
