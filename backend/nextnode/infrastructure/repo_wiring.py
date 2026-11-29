"""The container's GitHub wiring (#199). Kept out of ``container.py`` for its
500-line limit; ``Container`` inherits it, so tests still swap the adapters
with ``override_container(github=..., repo_store=...)``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from django.conf import settings
from django.core import signing
from django.db import transaction

from nextnode.application.repos.deps import RepoDeps
from nextnode.application.repos.ports import AccountFacts, GitHubApi, RepoStore
from nextnode.application.repos.use_cases import RepoUseCases
from nextnode.infrastructure.github.client import GitHubAppClient, UnconfiguredGitHub
from nextnode.infrastructure.github.fake import FakeGitHub
from nextnode.infrastructure.persistence.replacement import DjangoWorkspaceRoster
from nextnode.infrastructure.persistence.repos import DjangoAccountFacts, DjangoRepoStore

INSTALL_STATE_SALT = "nextnode.github.install"
INSTALL_STATE_MAX_AGE = 3600  # an hour to finish GitHub's install screen


class DjangoStateSigner:
    def sign(self, value: str) -> str:
        return signing.TimestampSigner(salt=INSTALL_STATE_SALT).sign(value)

    def unsign(self, token: str) -> str | None:
        try:
            return signing.TimestampSigner(salt=INSTALL_STATE_SALT).unsign(
                token, max_age=INSTALL_STATE_MAX_AGE
            )
        except signing.BadSignature:
            return None


def _github() -> GitHubApi:
    config = settings.ENV.github
    if config is None:
        return UnconfiguredGitHub()
    if config.fake:
        return FakeGitHub(config.webhook_secret)
    return GitHubAppClient(
        config.app_id,
        config.slug,
        config.private_key,
        config.webhook_secret,
        config.template_repo,
        config.api_url,
    )


class RepoAwareRoster(DjangoWorkspaceRoster):
    """The team chat's roster (A10), which also brings repository access in line
    after every join, leave, removal or new Lead (#199)."""

    def sync(self, project_id: int, account_ids: list[int]) -> None:
        super().sync(project_id, account_ids)
        from nextnode.infrastructure.container import get_container  # the wired container, at call time

        get_container().repos.sync.schedule(project_id)


def schedule_repo_sync(project_id: int) -> None:
    from nextnode.infrastructure.container import get_container

    get_container().repos.sync.schedule(project_id)


@dataclass(frozen=True, kw_only=True)
class RepoWiring:
    github: GitHubApi = field(default_factory=_github)
    repo_store: RepoStore = field(default_factory=DjangoRepoStore)
    repo_accounts: AccountFacts = field(default_factory=DjangoAccountFacts)

    @property
    def repos(self) -> RepoUseCases:
        c: Any = self  # the Container, which holds the shared adapters below
        github_config = settings.ENV.github
        return RepoUseCases(
            RepoDeps(
                projects=c.projects,
                store=self.repo_store,
                github=self.github,
                accounts=self.repo_accounts,
                names=c.account_names,
                notifications=c.notifications,
                clock=c.clock,
                uow=c.uow,
                signer=DjangoStateSigner(),
                after_commit=transaction.on_commit,
                require_mfa=settings.ENV.repo_admin_require_mfa,
                template_repo=github_config.template_repo if github_config else "",
            )
        )
