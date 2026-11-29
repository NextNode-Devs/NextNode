"""What every GitHub use case (#199) shares, and the access sync."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Protocol

from nextnode.application.conversations.ports import AccountNames, Clock
from nextnode.application.ports import Actor, Notification, NotificationCategory, NotificationSender
from nextnode.application.projects.ports import ProjectRecord, ProjectRepository, UnitOfWork
from nextnode.application.repos.ports import (
    AccountFacts,
    AuditEntry,
    GitHubApi,
    GitHubRefusedError,
    GitHubUnavailableError,
    RepoStore,
)
from nextnode.domain.errors import ForbiddenError, NotFoundError
from nextnode.domain.projects import ProjectStatus
from nextnode.domain.repos import NDA_VERSION, LinkedRepository, RepoRole, desired_access, plan_changes

logger = logging.getLogger(__name__)
PROJECT_NOT_FOUND = "We couldn't find that project."


class StateSigner(Protocol):
    """Signs the ``state`` NextNode sends through GitHub's install screen, so the
    installation that comes back is tied to this client and project."""

    def sign(self, value: str) -> str: ...

    def unsign(self, token: str) -> str | None:
        """The value, or ``None`` when the token is forged or older than an hour."""
        ...


class AfterCommit(Protocol):
    def __call__(self, work) -> None:
        """Runs ``work`` once the current transaction commits (GitHub calls never
        happen inside a database transaction, and never undo a team change)."""
        ...


@dataclass(frozen=True)
class RepoDeps:
    projects: ProjectRepository
    store: RepoStore
    github: GitHubApi
    accounts: AccountFacts
    names: AccountNames
    notifications: NotificationSender
    clock: Clock
    uow: UnitOfWork
    signer: StateSigner
    after_commit: AfterCommit
    require_mfa: bool
    template_repo: str  # owner/name


def role_on(record: ProjectRecord, actor: Actor) -> str | None:
    if record.team.is_lead(actor.account_id):
        return "lead"
    if record.team.is_member(actor.account_id):
        return "member"
    if actor.account_id == record.project.owner_account_id:
        return "client" if record.project.is_client_project else "lead"
    return None


def load(d: RepoDeps, actor: Actor, project_id: int) -> tuple[ProjectRecord, str]:
    record = d.projects.get(project_id)
    role = role_on(record, actor) if record else None
    if record is None or role is None:
        raise NotFoundError(PROJECT_NOT_FOUND)
    return record, role


def load_for_page(d: RepoDeps, actor: Actor, project_id: int) -> tuple[ProjectRecord, str]:
    """Like ``load``, and a developer with live Jobs access sees the page as ``job_developer``."""
    record = d.projects.get(project_id)
    role = role_on(record, actor) if record else None
    if record is not None and role is None and actor.account_id is not None:
        now = d.clock.now()
        if any(g.account_id == actor.account_id and g.live(now) for g in d.store.job_grants(project_id)):
            role = "job_developer"
    if record is None or role is None:
        raise NotFoundError(PROJECT_NOT_FOUND)
    return record, role


def ensure_second_factor(d: RepoDeps, actor: Actor) -> None:
    if d.require_mfa and not actor.second_factor:
        raise ForbiddenError("Sign in again with two-step verification to manage the repository.")


def ensure_confirmed(record: ProjectRecord, confirm: str | None) -> None:
    """Risky actions ask for the project's name, typed (instead of Clerk MFA, a paid feature)."""
    if (confirm or "").strip().casefold() != record.project.details.title.strip().casefold():
        raise ForbiddenError(f'Type the project name, "{record.project.details.title}", to confirm.')


def current_admin(record: ProjectRecord, repo: LinkedRepository) -> int | None:
    """The named repository admin while they're on the team, else the Team Lead."""
    team = record.team
    if team.is_member(repo.repo_admin_account_id) or team.is_lead(repo.repo_admin_account_id):
        return repo.repo_admin_account_id
    return team.lead_account_id


def project_state(record: ProjectRecord) -> str:
    if record.project.status is ProjectStatus.ARCHIVED:
        return "archived"
    if record.project.status is ProjectStatus.CLOSED:
        return "closed"
    return "active"


def tell(d: RepoDeps, people: set[int | None], kind: str, title: str, body: str, project_id: int) -> None:
    for person in people - {None}:
        assert person is not None
        d.notifications.send(
            Notification(
                person, NotificationCategory.TEAM, kind, title, body, f"/projects/{project_id}/repository"
            )
        )


class SyncAccess:
    """Brings GitHub in line with the team. Run after the change commits; a
    failure is logged and the daily check (``sync_github_access``) tries again."""

    def __init__(self, deps: RepoDeps) -> None:
        self._d = deps

    def schedule(self, project_id: int) -> None:
        self._d.after_commit(lambda: self.run(project_id))

    def desired(self, project_id: int) -> dict[str, RepoRole]:
        """Who should have which access right now (login -> role), from NextNode's own records."""
        repo = self._d.store.repository(project_id)
        record = self._d.projects.get(project_id)
        return {} if repo is None or record is None else self._desired(project_id, record, repo)

    def _desired(self, project_id: int, record: ProjectRecord, repo: LinkedRepository) -> dict[str, RepoRole]:
        d = self._d
        team = record.team
        people = sorted({*team.member_account_ids, *([team.lead_account_id] if team.lead_account_id else [])})
        grants = d.store.job_grants(project_id)
        everyone = sorted({*people, *(g.account_id for g in grants)})
        return desired_access(
            repo_admin_id=current_admin(record, repo),
            member_ids=people,
            project_state=project_state(record),
            logins=d.accounts.github_logins(everyone),
            nda_accepted=d.store.nda_accepted(project_id, NDA_VERSION),
            allowed=d.accounts.active_accounts(everyone),
            job_grants=grants,
            now=d.clock.now(),
        )

    def run(self, project_id: int, actor_id: int | None = None) -> list[str]:
        d = self._d
        repo = d.store.repository(project_id)
        record = d.projects.get(project_id)
        if repo is None or record is None or repo.disconnected_at is not None or not d.github.configured:
            return []
        now = d.clock.now()
        desired = self._desired(project_id, record, repo)
        done: list[str] = []
        for change in plan_changes(desired, d.store.access(project_id)):
            invited = False
            try:
                if change.role is None:
                    d.github.remove_collaborator(repo.installation_id, repo.full_name, change.login)
                else:
                    invited = d.github.set_collaborator(
                        repo.installation_id, repo.full_name, change.login, change.role
                    )
            except (GitHubUnavailableError, GitHubRefusedError) as exc:
                logger.warning(
                    "GitHub access change for %s on project %s failed: %s", change.login, project_id, exc
                )
                if isinstance(exc, GitHubRefusedError) and change.role is not None and change.was is None:
                    self.request(project_id, record, repo, change.login, change.role, str(exc), actor_id)
                continue
            d.store.set_access(project_id, change.login, change.role, now, "invited" if invited else "joined")
            action = "access_removed" if change.role is None else "access_set"
            detail = f"{change.login}: {change.was or 'none'} -> {change.role or 'none'}"
            d.store.audit(AuditEntry(project_id, actor_id, action, detail, now))
            done.append(detail)
        for login, state in d.store.access_states(project_id).items():
            if state == "requested" and login not in desired:  # left the team before anyone added them
                d.store.set_access(project_id, login, None, now)
        return done

    def request(
        self,
        project_id: int,
        record: ProjectRecord,
        repo: LinkedRepository,
        login: str,
        role: RepoRole,
        reason: str,
        actor_id: int | None,
    ) -> None:
        """GitHub refused to invite them (usually the owner's "outside collaborators" setting):
        ask the people who can add them by hand, once."""
        d = self._d
        if d.store.access_states(project_id).get(login) == "requested":
            return
        now = d.clock.now()
        d.store.set_access(project_id, login, role, now, "requested")
        detail = f"{login}: GitHub refused the invitation ({reason}); the repository admin was asked"
        d.store.audit(AuditEntry(project_id, actor_id, "access_requested", detail, now))
        tell(
            d,
            {record.project.owner_account_id, current_admin(record, repo)},
            "repo_access_requested",
            f"Add @{login} to the repository",
            f"GitHub refused NextNode's invitation for @{login} to {repo.full_name}: {reason} "
            "Add them on GitHub (Settings, Collaborators), or allow outside collaborators.",
            project_id,
        )
