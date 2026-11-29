"""GitHub webhooks (#199): signature-checked, each delivery processed once.

What happens on GitHub reaches the project page in words a client reads:
CI passing or failing, a pull request merged, a preview link. Installations
and repositories the client removes disconnect the project; a repository
transferred by a handover is confirmed here.
"""

from __future__ import annotations

from dataclasses import replace
from typing import Any

from nextnode.application.repos.deps import RepoDeps, SyncAccess, tell
from nextnode.application.repos.ports import AuditEntry
from nextnode.domain.repos import RepoEvent


def _previous_owner(p: dict[str, Any]) -> str:
    """``repository.transferred`` says who owned it before: a user or an organisation."""
    before = ((p.get("changes") or {}).get("owner") or {}).get("from") or {}
    return (before.get("user") or before.get("organization") or {}).get("login", "")


class HandleGitHubWebhook:
    def __init__(self, deps: RepoDeps) -> None:
        self._d = deps
        self._sync = SyncAccess(deps)

    def execute(self, body: bytes, signature: str | None, delivery_id: str, event: str) -> str:
        d = self._d
        delivery = d.github.verify_webhook(body, signature, delivery_id, event)
        with d.uow.atomic():
            if not d.store.first_delivery(delivery.delivery_id):
                return "duplicate"
            handler = getattr(self, f"_on_{delivery.event}", None)
            return handler(delivery.payload) if handler else "ignored"

    # --- the app and repositories ---------------------------------------------------------------------

    def _on_installation(self, p: dict[str, Any]) -> str:
        if p.get("action") not in ("deleted", "suspend"):
            return "ignored"
        now = self._d.clock.now()
        for project_id in self._d.store.remove_installation(int(p["installation"]["id"]), now):
            self._disconnect(project_id, "The client removed the NextNode GitHub App.")
        return "disconnected"

    def _on_installation_repositories(self, p: dict[str, Any]) -> str:
        for gone in p.get("repositories_removed") or []:
            repo = self._d.store.repository_by_name(gone.get("full_name", ""))
            if repo is not None:
                self._disconnect(repo.project_id, "The client took the repository off the NextNode app.")
        return "ok"

    def _on_repository(self, p: dict[str, Any]) -> str:
        d, action = self._d, p.get("action")
        info = p.get("repository") or {}
        if action == "transferred":
            old = f"{_previous_owner(p)}/{info.get('name', '')}"
            repo = d.store.repository_by_name(old) or d.store.repository_by_name(info.get("full_name", ""))
            if repo is None:
                return "ignored"
            d.store.save_repository(
                replace(
                    repo,
                    full_name=info["full_name"],
                    html_url=info.get("html_url", repo.html_url),
                    transfer_to=None,
                )
            )
            self._event(
                repo.project_id,
                "transferred",
                f"The repository moved to {info['full_name']}",
                info.get("html_url", ""),
                "success",
            )
            d.store.audit(
                AuditEntry(repo.project_id, None, "transfer_confirmed", info["full_name"], d.clock.now())
            )
            return "transferred"
        repo = d.store.repository_by_name(info.get("full_name", ""))
        if repo is None:
            return "ignored"
        if action == "renamed":
            d.store.save_repository(
                replace(repo, full_name=info["full_name"], html_url=info.get("html_url", repo.html_url))
            )
            return "renamed"
        if action == "deleted":
            self._disconnect(repo.project_id, "The repository was deleted on GitHub.")
            return "disconnected"
        return "ignored"

    def _on_member(self, p: dict[str, Any]) -> str:
        """Someone changed access directly on GitHub, outside NextNode: record and re-sync."""
        repo = self._d.store.repository_by_name((p.get("repository") or {}).get("full_name", ""))
        if repo is None:
            return "ignored"
        login = (p.get("member") or {}).get("login", "someone")
        d, action, now = self._d, p.get("action"), self._d.clock.now()
        managed = {name.casefold(): name for name in d.store.access_states(repo.project_id)}
        known = managed.get(login.casefold())
        # a "requested" person isn't in ``access`` yet; the admin may just have added them by hand
        role = (
            (d.store.access(repo.project_id).get(known) or self._sync.desired(repo.project_id).get(known))
            if known
            else None
        )
        if known and role and action == "added":  # they accepted NextNode's invitation
            d.store.set_access(repo.project_id, known, role, now, "joined")
            d.store.audit(
                AuditEntry(repo.project_id, None, "access_joined", f"{known} joined on GitHub", now)
            )
            return "joined"
        if known and action == "removed":  # forget it, so the sync invites them again while on the team
            d.store.set_access(repo.project_id, known, None, now)
        detail = f"{login} was {action} on GitHub, outside NextNode"
        self._d.store.audit(
            AuditEntry(repo.project_id, None, "access_changed_on_github", detail, self._d.clock.now())
        )
        self._sync.schedule(repo.project_id)
        return "recorded"

    # --- what the team did ---------------------------------------------------------------------------------

    def _on_pull_request(self, p: dict[str, Any]) -> str:
        pr = p.get("pull_request") or {}
        repo = self._d.store.repository_by_name((p.get("repository") or {}).get("full_name", ""))
        if repo is None:
            return "ignored"
        if p.get("action") == "opened":  # ticks "open your first pull request" on their checklist
            author = (pr.get("user") or {}).get("login", "")
            url = pr.get("html_url", "")
            first = bool(author) and url.startswith("https://")
            first = first and self._d.store.record_first_pull_request(repo.project_id, author, url)
            return "first_pull_request" if first else "ignored"
        if p.get("action") != "closed" or not pr.get("merged"):
            return "ignored"
        self._event(
            repo.project_id,
            "pr_merged",
            f"Merged: {pr.get('title', 'a pull request')} (#{pr.get('number')})",
            pr.get("html_url", ""),
            "success",
        )
        return "recorded"

    def _ci(self, p: dict[str, Any], run: dict[str, Any]) -> str:
        if p.get("action") != "completed":
            return "ignored"
        repo = self._d.store.repository_by_name((p.get("repository") or {}).get("full_name", ""))
        if repo is None:
            return "ignored"
        passed = run.get("conclusion") == "success"
        branch = run.get("head_branch") or "a branch"
        title = f"Tests {'passing' if passed else 'failing'} on {branch}"
        self._event(
            repo.project_id,
            "ci",
            title,
            run.get("html_url") or run.get("url", ""),
            "success" if passed else "failure",
        )
        return "recorded"

    def _on_workflow_run(self, p: dict[str, Any]) -> str:
        return self._ci(p, p.get("workflow_run") or {})

    def _on_check_suite(self, p: dict[str, Any]) -> str:
        return "ignored"  # workflow_run already reports the template's CI; kept for other CI apps later

    def _on_deployment_status(self, p: dict[str, Any]) -> str:
        status = p.get("deployment_status") or {}
        if status.get("state") != "success":
            return "ignored"
        repo = self._d.store.repository_by_name((p.get("repository") or {}).get("full_name", ""))
        url = status.get("environment_url") or status.get("target_url") or ""
        if repo is None or not url.startswith("https://"):
            return "ignored"
        environment = (p.get("deployment") or {}).get("environment") or "preview"
        self._event(repo.project_id, "preview", f"New {environment} ready to look at", url, "success")
        return "recorded"

    def _on_push(self, p: dict[str, Any]) -> str:
        repo = self._d.store.repository_by_name((p.get("repository") or {}).get("full_name", ""))
        if repo is None or p.get("ref") != f"refs/heads/{repo.default_branch}":
            return "ignored"
        count = len(p.get("commits") or [])
        self._event(
            repo.project_id,
            "push",
            f"{count} change{'s' if count != 1 else ''} added to {repo.default_branch}",
            p.get("compare", ""),
            "info",
        )
        return "recorded"

    # --- helpers --------------------------------------------------------------------------

    def _event(self, project_id: int, kind: str, title: str, url: str, status: str) -> None:
        self._d.store.add_event(RepoEvent(project_id, kind, title[:200], url, status, self._d.clock.now()))

    def _disconnect(self, project_id: int, why: str) -> None:
        d = self._d
        repo = d.store.repository(project_id)
        if repo is None or repo.disconnected_at is not None:
            return
        d.store.save_repository(replace(repo, disconnected_at=d.clock.now()))
        d.store.audit(AuditEntry(project_id, None, "disconnected", why, d.clock.now()))
        record = d.projects.get(project_id)
        if record is not None:
            people = {record.project.owner_account_id, record.team.lead_account_id}
            tell(d, people, "repo_disconnected", "The repository is disconnected", why, project_id)
