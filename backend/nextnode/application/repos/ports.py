"""What the GitHub feature (#199) needs from GitHub and from storage.

``GitHubApi`` is the only door to GitHub. Its adapter signs a short JWT with
the app's private key and swaps it for an installation token that lasts an
hour and covers only the repositories the client chose; tokens stay on the
server, never in the browser.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from nextnode.domain.repos import Installation, JobGrant, LinkedRepository, RepoEvent, RepoRole


class GitHubUnavailableError(Exception):
    """GitHub can't be reached, or the app isn't configured. Safe to show."""


class GitHubRefusedError(Exception):
    """GitHub said no (a name taken, no permission). The message is safe to show."""


class InvalidGitHubWebhookError(GitHubRefusedError):
    """The webhook's signature doesn't match: it didn't come from GitHub."""


@dataclass(frozen=True)
class InstallationInfo:
    account_login: str
    account_type: str  # Organization | User


@dataclass(frozen=True)
class RepoInfo:
    full_name: str
    html_url: str
    default_branch: str


@dataclass(frozen=True)
class WebhookDelivery:
    """A signature-checked GitHub webhook, reduced to what the use cases need."""

    delivery_id: str
    event: str  # X-GitHub-Event
    payload: dict


class GitHubApi(Protocol):
    @property
    def configured(self) -> bool: ...

    def install_url(self, state: str) -> str:
        """Where a client installs the app; GitHub sends them back to the Setup URL with ``state``."""
        ...

    def installation(self, installation_id: int) -> InstallationInfo: ...

    def installation_repositories(self, installation_id: int) -> list[str]: ...

    def create_from_template(
        self, installation_id: int, owner: str, name: str, private: bool, description: str
    ) -> RepoInfo: ...

    def repository(self, installation_id: int, full_name: str) -> RepoInfo: ...

    def protect_branch(
        self, installation_id: int, full_name: str, branch: str, required_check: str
    ) -> None: ...

    def put_file(
        self, installation_id: int, full_name: str, path: str, content: str, message: str
    ) -> None: ...

    def set_collaborator(self, installation_id: int, full_name: str, login: str, role: RepoRole) -> bool:
        """Invites (GitHub emails them) or changes their role. ``True`` when GitHub sent an
        invitation they still have to accept; ``False`` when access applied straight away."""
        ...

    def membership(self, installation_id: int, full_name: str, login: str) -> str:
        """``collaborator``, ``invited`` (a live invitation) or ``none``. An expired invitation
        counts as ``none`` and is withdrawn, so a fresh one can be sent."""
        ...

    def remove_collaborator(self, installation_id: int, full_name: str, login: str) -> None: ...

    def collaborators(self, installation_id: int, full_name: str) -> dict[str, str]:
        """Everyone with direct access, login -> GitHub's permission name."""
        ...

    def transfer(self, installation_id: int, full_name: str, new_owner: str) -> None: ...

    def verify_webhook(
        self, body: bytes, signature: str | None, delivery_id: str, event: str
    ) -> WebhookDelivery:
        """Checks ``X-Hub-Signature-256``; raises ``GitHubRefusedError`` when it doesn't match."""
        ...


@dataclass(frozen=True)
class AuditEntry:
    project_id: int
    actor_account_id: int | None  # None: NextNode itself (a sync or the daily check)
    action: str  # e.g. access_added, access_removed, repo_created, admin_changed, nda_accepted
    detail: str
    at: datetime


class RepoStore(Protocol):
    # installations
    def save_installation(self, installation: Installation, project_id: int) -> None: ...

    def installation_for_project(self, project_id: int) -> Installation | None: ...

    def installation(self, installation_id: int) -> Installation | None: ...

    def remove_installation(self, installation_id: int, at: datetime) -> list[int]:
        """Marks it removed; returns the projects whose repository it held."""
        ...

    # the repository
    def repository(self, project_id: int) -> LinkedRepository | None: ...

    def repository_by_name(self, full_name: str) -> LinkedRepository | None: ...

    def save_repository(self, repo: LinkedRepository) -> None: ...

    def linked_projects(self) -> list[int]: ...

    # access, NDA and job grants
    def access(self, project_id: int) -> dict[str, RepoRole]:
        """What NextNode last gave each person (login -> role); ``requested`` isn't access yet."""
        ...

    def set_access(
        self, project_id: int, login: str, role: RepoRole | None, at: datetime, state: str = "invited"
    ) -> None:
        """Records (or with ``None`` forgets) what NextNode gave them; ``state`` is ``invited``,
        ``joined`` or ``requested`` (GitHub refused, so the repository admin was asked)."""
        ...

    def access_states(self, project_id: int) -> dict[str, str]:
        """Every recorded person, login -> state, including ``requested``."""
        ...

    def record_first_pull_request(self, project_id: int, login: str, url: str) -> bool:
        """Keeps the first pull request a team developer opened (their getting-started
        checklist); later ones change nothing. ``False`` when they aren't recorded or had one."""
        ...

    def first_pull_request(self, project_id: int, login: str) -> str | None: ...

    def nda_accepted(self, project_id: int, version: str) -> set[int]: ...

    def accept_nda(self, project_id: int, account_id: int, version: str, at: datetime) -> bool: ...

    def job_grants(self, project_id: int) -> list[JobGrant]: ...

    def add_job_grant(self, grant: JobGrant) -> JobGrant: ...

    def revoke_job_grant(self, grant_id: int, at: datetime) -> None: ...

    # what GitHub reported, and the audit log
    def add_event(self, event: RepoEvent) -> None: ...

    def events(self, project_id: int, limit: int) -> list[RepoEvent]: ...

    def latest_event(self, project_id: int, kind: str) -> RepoEvent | None: ...

    def audit(self, entry: AuditEntry) -> None: ...

    def audit_log(self, project_id: int, limit: int) -> list[AuditEntry]: ...

    def first_delivery(self, delivery_id: str) -> bool:
        """``True`` the first time a webhook delivery id is seen (each is processed once)."""
        ...


class AccountFacts(Protocol):
    def github_logins(self, account_ids: list[int]) -> dict[int, str]:
        """The GitHub username on each developer's profile (only those with one)."""
        ...

    def active_accounts(self, account_ids: list[int]) -> set[int]:
        """Those not deactivated or deleted (A0)."""
        ...
