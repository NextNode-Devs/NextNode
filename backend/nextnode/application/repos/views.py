"""Reading a project's repository (#199), and the daily check."""

from __future__ import annotations

from nextnode.application.ports import Actor
from nextnode.application.repos.deps import (
    RepoDeps,
    SyncAccess,
    current_admin,
    load,
    load_for_page,
    project_state,
    tell,
)
from nextnode.application.repos.ports import AuditEntry, GitHubRefusedError, GitHubUnavailableError
from nextnode.domain.errors import ForbiddenError
from nextnode.domain.repos import NDA_VERSION

NDA_TEXT = "To be defined"  # Phase 2 decisions, "Legal wording": no legal terms are invented

GITHUB_ROLE = {
    "admin": "admin",
    "maintain": "maintain",
    "write": "push",
    "push": "push",
    "triage": "pull",
    "read": "pull",
    "pull": "pull",
}


class RepoViews:
    def __init__(self, deps: RepoDeps) -> None:
        self._d = deps

    def page(self, actor: Actor, project_id: int) -> dict:
        """The Repository page: what's linked, the viewer's access and what GitHub reported."""
        d = self._d
        record, role = load_for_page(d, actor, project_id)
        installation = d.store.installation_for_project(project_id)
        repo = d.store.repository(project_id)
        me = actor.account_id
        on_team = role in ("lead", "member", "job_developer")
        accepted = me in d.store.nda_accepted(project_id, NDA_VERSION) if me else False
        login = d.accounts.github_logins([me]).get(me) if me else None
        admin = current_admin(record, repo) if repo else None
        my_access = d.store.access(project_id).get(login) if login else None
        my_state = d.store.access_states(project_id).get(login) if login and repo else None
        first_pr = d.store.first_pull_request(project_id, login) if login and repo and on_team else None
        preview = d.store.latest_event(project_id, "preview") if repo else None
        actions: list[str] = []
        installs = role == "client" or (role == "lead" and not record.project.is_client_project)
        if d.github.configured and (installation is None or not installation.active) and installs:
            actions.append("install_app")  # the client; on a developer project, its Lead
        if repo is None and installation is not None and installation.active and role == "lead":
            actions.append("create_repository" if installation.is_organization else "connect_repository")
        if repo is not None and on_team and not accepted:
            actions.append("accept_nda")
        connected = repo is not None and repo.disconnected_at is None
        if connected and on_team and accepted and login and my_state != "joined":
            if login in SyncAccess(d).desired(project_id):
                actions.append("join_repository")  # missed, expired or refused: ask again
        if repo is not None and me == admin:
            actions += ["sync_access", "view_audit_log"]
        if repo is not None and role == "lead":
            actions.append("set_repo_admin")
        if repo is not None and role == "lead" and not record.project.is_client_project:
            actions.append("transfer_repository")
        names = d.names.names([admin]) if admin else {}
        return {
            "project_id": project_id,
            "viewer_role": role,
            "configured": d.github.configured,
            "installation": None
            if installation is None
            else {
                "account_login": installation.account_login,
                "account_type": installation.account_type,
                "active": installation.active,
            },
            "repository": None
            if repo is None
            else {
                "full_name": repo.full_name,
                "html_url": repo.html_url,
                "default_branch": repo.default_branch,
                "created_by_nextnode": repo.created_by_nextnode,
                "connected": repo.disconnected_at is None,
                "transfer_to": repo.transfer_to,
                "repo_admin": {"account_id": admin, "display_name": names.get(admin, "")} if admin else None,
            },
            "project_state": project_state(record),
            "nda": {"version": NDA_VERSION, "text": NDA_TEXT, "accepted": accepted, "required": on_team},
            "my_github_login": login,
            "my_access": my_access.value if my_access else None,
            "my_access_state": my_state,  # invited | joined | requested
            "invitation_url": f"{repo.html_url}/invitations" if repo else None,
            "my_first_pull_request_url": first_pr,
            # The newest preview deployment GitHub reported: "Try the latest version" for the client too
            "latest_preview": None
            if preview is None
            else {"url": preview.url, "title": preview.title, "at": preview.at.isoformat()},
            "needs_github_login": on_team and login is None,
            "activity": [
                {"kind": e.kind, "title": e.title, "url": e.url, "status": e.status, "at": e.at.isoformat()}
                for e in d.store.events(project_id, 30)
            ],
            "actions": actions,
        }

    def audit_log(self, actor: Actor, project_id: int) -> list[dict]:
        """Every access change, for the client and the repository admin."""
        d = self._d
        record, role = load(d, actor, project_id)
        repo = d.store.repository(project_id)
        if role != "client" and (repo is None or actor.account_id != current_admin(record, repo)):
            raise ForbiddenError("The audit log is for the client and the repository admin.")
        return [
            {
                "actor_account_id": e.actor_account_id,
                "action": e.action,
                "detail": e.detail,
                "at": e.at.isoformat(),
            }
            for e in d.store.audit_log(project_id, 200)
        ]


class DailyCheck:
    """``manage.py sync_github_access``: re-syncs every linked repository (expired
    job access ends, failed changes are retried) and flags anyone with access
    who isn't on the team, without removing them (the client may add their own people)."""

    def __init__(self, deps: RepoDeps) -> None:
        self._d = deps
        self._sync = SyncAccess(deps)

    def run(self) -> dict[int, list[str]]:
        d = self._d
        flagged: dict[int, list[str]] = {}
        for project_id in d.store.linked_projects():
            self._sync.run(project_id)
            repo = d.store.repository(project_id)
            record = d.projects.get(project_id)
            if repo is None or record is None or repo.disconnected_at is not None:
                continue
            try:
                on_github = d.github.collaborators(repo.installation_id, repo.full_name)
            except (GitHubUnavailableError, GitHubRefusedError):
                continue
            managed = {login.casefold() for login in d.store.access(project_id)}
            unknown = sorted(
                login
                for login, permission in on_github.items()
                if login.casefold() not in managed
                and login.casefold() != repo.owner.casefold()
                and GITHUB_ROLE.get(permission) != "admin"
            )
            if unknown:
                flagged[project_id] = unknown
                detail = f"not on the team: {', '.join(unknown)}"
                d.store.audit(AuditEntry(project_id, None, "drift_flagged", detail, d.clock.now()))
                people = {record.project.owner_account_id, current_admin(record, repo)}
                tell(
                    d,
                    people,
                    "repo_access_flagged",
                    "Someone outside the team has repository access",
                    f"{', '.join(unknown)} can reach {repo.full_name} but isn't on the team.",
                    project_id,
                )
        return flagged
