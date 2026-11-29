"""Django adapters for the GitHub feature's stores (#199). ORM models never leave this module."""

from __future__ import annotations

from datetime import datetime

from django.db import IntegrityError, transaction

from nextnode.application.repos.ports import AuditEntry
from nextnode.domain.accounts import AccountStatus
from nextnode.domain.repos import Installation, JobGrant, LinkedRepository, RepoEvent, RepoRole
from nextnode.infrastructure.persistence.models import AccountModel, DeveloperProfileModel
from nextnode.infrastructure.persistence.repo_models import (
    GitHubDeliveryModel,
    GitHubInstallationModel,
    JobGrantModel,
    LinkedRepositoryModel,
    NdaAcceptanceModel,
    ProjectInstallationModel,
    RepoAccessModel,
    RepoAuditModel,
    RepoEventModel,
)


def _installation(row: GitHubInstallationModel) -> Installation:
    return Installation(
        row.installation_id,
        row.account_login,
        row.account_type,
        row.client_id,
        row.installed_at,
        row.removed_at,
    )


def _repo(row: LinkedRepositoryModel) -> LinkedRepository:
    return LinkedRepository(
        project_id=row.project_id,
        installation_id=row.installation.installation_id,
        full_name=row.full_name,
        html_url=row.html_url,
        default_branch=row.default_branch,
        repo_admin_account_id=row.repo_admin_id,
        created_by_nextnode=row.created_by_nextnode,
        linked_at=row.linked_at,
        disconnected_at=row.disconnected_at,
        transfer_to=row.transfer_to or None,
    )


class DjangoRepoStore:
    # --- installations -------------------------------------------------------------------------

    def save_installation(self, installation: Installation, project_id: int) -> None:
        row, _ = GitHubInstallationModel.objects.update_or_create(
            installation_id=installation.installation_id,
            defaults={
                "account_login": installation.account_login,
                "account_type": installation.account_type,
                "client_id": installation.client_account_id,
                "installed_at": installation.installed_at,
                "removed_at": None,
            },
        )
        ProjectInstallationModel.objects.update_or_create(
            project_id=project_id, defaults={"installation": row}
        )

    def installation_for_project(self, project_id: int) -> Installation | None:
        link = (
            ProjectInstallationModel.objects.select_related("installation")
            .filter(project_id=project_id)
            .first()
        )
        return _installation(link.installation) if link else None

    def installation(self, installation_id: int) -> Installation | None:
        row = GitHubInstallationModel.objects.filter(installation_id=installation_id).first()
        return _installation(row) if row else None

    def remove_installation(self, installation_id: int, at: datetime) -> list[int]:
        GitHubInstallationModel.objects.filter(installation_id=installation_id).update(removed_at=at)
        return list(
            LinkedRepositoryModel.objects.filter(installation__installation_id=installation_id).values_list(
                "project_id", flat=True
            )
        )

    # --- the repository ----------------------------------------------------------------------------

    def repository(self, project_id: int) -> LinkedRepository | None:
        row = (
            LinkedRepositoryModel.objects.select_related("installation").filter(project_id=project_id).first()
        )
        return _repo(row) if row else None

    def repository_by_name(self, full_name: str) -> LinkedRepository | None:
        if not full_name:
            return None
        row = (
            LinkedRepositoryModel.objects.select_related("installation")
            .filter(full_name__iexact=full_name)
            .first()
        )
        return _repo(row) if row else None

    def save_repository(self, repo: LinkedRepository) -> None:
        installation = GitHubInstallationModel.objects.get(installation_id=repo.installation_id)
        LinkedRepositoryModel.objects.update_or_create(
            project_id=repo.project_id,
            defaults={
                "installation": installation,
                "full_name": repo.full_name,
                "html_url": repo.html_url,
                "default_branch": repo.default_branch,
                "repo_admin_id": repo.repo_admin_account_id,
                "created_by_nextnode": repo.created_by_nextnode,
                "linked_at": repo.linked_at,
                "disconnected_at": repo.disconnected_at,
                "transfer_to": repo.transfer_to or "",
            },
        )

    def linked_projects(self) -> list[int]:
        return list(
            LinkedRepositoryModel.objects.filter(disconnected_at__isnull=True).values_list(
                "project_id", flat=True
            )
        )

    # --- access, NDA, job grants ----------------------------------------------------------------------

    def access(self, project_id: int) -> dict[str, RepoRole]:
        rows = RepoAccessModel.objects.filter(project_id=project_id).exclude(state="requested")
        return {r.github_login: RepoRole(r.role) for r in rows}

    def record_first_pull_request(self, project_id: int, login: str, url: str) -> bool:
        rows = RepoAccessModel.objects.filter(
            project_id=project_id, github_login__iexact=login, first_pull_request_url=""
        )
        return rows.update(first_pull_request_url=url[:500]) > 0

    def first_pull_request(self, project_id: int, login: str) -> str | None:
        row = RepoAccessModel.objects.filter(project_id=project_id, github_login__iexact=login).first()
        return row.first_pull_request_url or None if row else None

    def access_states(self, project_id: int) -> dict[str, str]:
        rows = RepoAccessModel.objects.filter(project_id=project_id)
        return {r.github_login: r.state for r in rows}

    def set_access(
        self, project_id: int, login: str, role: RepoRole | None, at: datetime, state: str = "invited"
    ) -> None:
        rows = RepoAccessModel.objects.filter(project_id=project_id, github_login__iexact=login)
        if role is None:
            rows.delete()
            return
        if not rows.update(role=role.value, state=state, updated_at=at):
            RepoAccessModel.objects.create(
                project_id=project_id, github_login=login, role=role.value, state=state, updated_at=at
            )

    def nda_accepted(self, project_id: int, version: str) -> set[int]:
        return set(
            NdaAcceptanceModel.objects.filter(project_id=project_id, version=version).values_list(
                "account_id", flat=True
            )
        )

    def accept_nda(self, project_id: int, account_id: int, version: str, at: datetime) -> bool:
        try:
            with transaction.atomic():
                NdaAcceptanceModel.objects.create(
                    project_id=project_id, account_id=account_id, version=version, accepted_at=at
                )
        except IntegrityError:
            return False  # accepted already
        return True

    def job_grants(self, project_id: int) -> list[JobGrant]:
        return [
            JobGrant(r.project_id, r.account_id, r.job_ref, r.branch, r.expires_at, r.revoked_at, r.id)
            for r in JobGrantModel.objects.filter(project_id=project_id)
        ]

    def add_job_grant(self, grant: JobGrant) -> JobGrant:
        row = JobGrantModel.objects.create(
            project_id=grant.project_id,
            account_id=grant.account_id,
            job_ref=grant.job_ref,
            branch=grant.branch,
            expires_at=grant.expires_at,
        )
        return JobGrant(row.project_id, row.account_id, row.job_ref, row.branch, row.expires_at, None, row.id)

    def revoke_job_grant(self, grant_id: int, at: datetime) -> None:
        JobGrantModel.objects.filter(pk=grant_id, revoked_at__isnull=True).update(revoked_at=at)

    # --- events, audit and deliveries --------------------------------------------------------------------

    def add_event(self, event: RepoEvent) -> None:
        RepoEventModel.objects.create(
            project_id=event.project_id,
            kind=event.kind,
            title=event.title,
            url=event.url[:500],
            status=event.status,
            at=event.at,
        )

    def events(self, project_id: int, limit: int) -> list[RepoEvent]:
        rows = RepoEventModel.objects.filter(project_id=project_id)[:limit]
        return [RepoEvent(r.project_id, r.kind, r.title, r.url, r.status, r.at, r.id) for r in rows]

    def latest_event(self, project_id: int, kind: str) -> RepoEvent | None:
        r = RepoEventModel.objects.filter(project_id=project_id, kind=kind).first()
        return RepoEvent(r.project_id, r.kind, r.title, r.url, r.status, r.at, r.id) if r else None

    def audit(self, entry: AuditEntry) -> None:
        RepoAuditModel.objects.create(
            project_id=entry.project_id,
            actor_id=entry.actor_account_id,
            action=entry.action,
            detail=entry.detail[:500],
            at=entry.at,
        )

    def audit_log(self, project_id: int, limit: int) -> list[AuditEntry]:
        rows = RepoAuditModel.objects.filter(project_id=project_id)[:limit]
        return [AuditEntry(r.project_id, r.actor_id, r.action, r.detail, r.at) for r in rows]

    def first_delivery(self, delivery_id: str) -> bool:
        try:
            with transaction.atomic():
                GitHubDeliveryModel.objects.create(delivery_id=delivery_id[:64])
        except IntegrityError:
            return False
        return True


class DjangoAccountFacts:
    def github_logins(self, account_ids: list[int]) -> dict[int, str]:
        rows = DeveloperProfileModel.objects.filter(account_id__in=account_ids).exclude(github_username="")
        return dict(rows.values_list("account_id", "github_username"))

    def active_accounts(self, account_ids: list[int]) -> set[int]:
        rows = AccountModel.objects.filter(pk__in=account_ids, status=AccountStatus.ACTIVE.value)
        return set(rows.values_list("id", flat=True))
