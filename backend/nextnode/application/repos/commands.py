"""What people do with a project's repository (#199)."""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime

from nextnode.application.ports import Actor
from nextnode.application.repos.deps import (
    RepoDeps,
    SyncAccess,
    current_admin,
    ensure_confirmed,
    ensure_second_factor,
    load,
    load_for_page,
    tell,
)
from nextnode.application.repos.ports import AuditEntry, GitHubRefusedError, GitHubUnavailableError
from nextnode.domain.errors import ConflictError, ForbiddenError, InvalidStateTransitionError, ValidationError
from nextnode.domain.repos import NDA_VERSION, Installation, JobGrant, LinkedRepository, clean_repo_name

REQUIRED_CHECK = "ci"  # the template's CI job; branch protection requires it


def _available(d: RepoDeps) -> None:
    if not d.github.configured:
        raise GitHubUnavailableError("The NextNode GitHub App isn't set up on this server yet.")


class RepoCommands:
    def __init__(self, deps: RepoDeps) -> None:
        self._d = deps
        self._sync = SyncAccess(deps)

    def _audit(self, project_id: int, actor: Actor, action: str, detail: str) -> None:
        self._d.store.audit(AuditEntry(project_id, actor.account_id, action, detail, self._d.clock.now()))

    def _admin_of(
        self, actor: Actor, project_id: int, *, confirm_with: str | None = None
    ) -> LinkedRepository:
        record, _ = load(self._d, actor, project_id)
        repo = self._d.store.repository(project_id)
        if repo is None:
            raise InvalidStateTransitionError("This project has no repository yet.")
        if actor.account_id != current_admin(record, repo):
            raise ForbiddenError("Only the project's repository admin can do that.")
        ensure_second_factor(self._d, actor)
        if confirm_with is not None:
            ensure_confirmed(record, confirm_with)
        return repo

    # --- installing (the client) ----------------------------------------------------------------

    def install_url(self, actor: Actor, project_id: int) -> str:
        d = self._d
        _available(d)
        record, role = load(d, actor, project_id)
        if role != "client" and not (role == "lead" and not record.project.is_client_project):
            raise ForbiddenError("The client installs the NextNode GitHub App on their own GitHub account.")
        return d.github.install_url(d.signer.sign(f"{project_id}:{actor.account_id}"))

    def complete_install(self, actor: Actor, installation_id: int, state: str) -> int:
        """GitHub sent the client back with ``installation_id``; check both before trusting it."""
        d = self._d
        _available(d)
        signed = d.signer.unsign(state)
        if signed is None:
            raise ForbiddenError("This GitHub link has expired. Start the install again from the project.")
        project_id, account_id = (int(part) for part in signed.split(":"))
        if account_id != actor.account_id:
            raise ForbiddenError("This GitHub install was started by someone else.")
        load(d, actor, project_id)
        info = d.github.installation(installation_id)  # proves the installation exists, and whose it is
        installation = Installation(
            installation_id, info.account_login, info.account_type, account_id, d.clock.now()
        )
        with d.uow.atomic():
            d.store.save_installation(installation, project_id)
            self._audit(project_id, actor, "app_installed", f"on {info.account_type} {info.account_login}")
        return project_id

    # --- the repository (the repository admin) ------------------------------------------------------

    def create_repository(
        self, actor: Actor, project_id: int, name: str, private: bool = True
    ) -> LinkedRepository:
        d = self._d
        _available(d)
        record, role = load(d, actor, project_id)
        if role != "lead":
            raise ForbiddenError("The Team Lead creates the repository (or connects one).")
        ensure_second_factor(d, actor)
        installation = self._installation(project_id)
        if d.store.repository(project_id) is not None:
            raise ConflictError("This project already has a repository.")
        if not installation.is_organization:
            raise InvalidStateTransitionError(
                "GitHub doesn't let apps create repositories in a personal account. Ask the client to create "
                "an empty repository there and allow the NextNode app on it, then connect it here."
            )
        repo_name = clean_repo_name(name)
        info = d.github.create_from_template(
            installation.installation_id,
            installation.account_login,
            repo_name,
            private,
            f"{record.project.details.title} (built on NextNode)",
        )
        return self._link(actor, record.project.id or project_id, installation, info, created=True)

    def connect_repository(self, actor: Actor, project_id: int, full_name: str) -> LinkedRepository:
        d = self._d
        _available(d)
        _, role = load(d, actor, project_id)
        if role != "lead":
            raise ForbiddenError("The Team Lead connects the repository.")
        ensure_second_factor(d, actor)
        installation = self._installation(project_id)
        if d.store.repository(project_id) is not None:
            raise ConflictError("This project already has a repository.")
        allowed = {n.casefold(): n for n in d.github.installation_repositories(installation.installation_id)}
        exact = allowed.get(full_name.strip().casefold())
        if exact is None:
            message = "The client hasn't allowed the NextNode app on that repository yet."
            raise ValidationError(message, {"full_name": [message]})
        info = d.github.repository(installation.installation_id, exact)
        return self._link(actor, project_id, installation, info, created=False)

    def _installation(self, project_id: int) -> Installation:
        installation = self._d.store.installation_for_project(project_id)
        if installation is None or not installation.active:
            raise InvalidStateTransitionError("The client hasn't installed the NextNode GitHub App yet.")
        return installation

    def _link(
        self, actor: Actor, project_id: int, inst: Installation, info, *, created: bool
    ) -> LinkedRepository:
        d = self._d
        assert actor.account_id is not None
        repo = LinkedRepository(
            project_id,
            inst.installation_id,
            info.full_name,
            info.html_url,
            info.default_branch,
            actor.account_id,
            created,
            d.clock.now(),
        )
        setup = []
        try:
            d.github.protect_branch(inst.installation_id, info.full_name, info.default_branch, REQUIRED_CHECK)
            setup.append("branch protection")
        except GitHubRefusedError as exc:
            setup.append(f"branch protection not set ({exc})")
        logins = d.accounts.github_logins([actor.account_id])
        if created and actor.account_id in logins:
            codeowners = (
                "# Changes to workflows and CODEOWNERS need the repository admin's review.\n"
                f"/.github/ @{logins[actor.account_id]}\n"
            )
            try:
                d.github.put_file(
                    inst.installation_id,
                    info.full_name,
                    ".github/CODEOWNERS",
                    codeowners,
                    "NextNode: set CODEOWNERS",
                )
                setup.append("CODEOWNERS")
            except GitHubRefusedError as exc:
                setup.append(f"CODEOWNERS not set ({exc})")
        with d.uow.atomic():
            d.store.save_repository(repo)
            self._audit(
                project_id,
                actor,
                "repo_created" if created else "repo_connected",
                f"{info.full_name}; {', '.join(setup)}",
            )
            self._sync.schedule(project_id)
            record = d.projects.get(project_id)
            if record is not None:  # everyone on the team: accept the NDA to get the invitation
                team = {*record.team.member_account_ids, record.team.lead_account_id} - {actor.account_id}
                tell(
                    d,
                    team,
                    "repo_ready",
                    "The project's repository is ready",
                    f"Accept the NDA on the project's Code page and GitHub invites you to {info.full_name}.",
                    project_id,
                )
        return repo

    # --- the people ------------------------------------------------------------------------------------

    def join_repository(self, actor: Actor, project_id: int) -> str:
        """A team member who missed the invitation (joined later, it expired, they declined it or
        added their GitHub username afterwards) asks for it now. Returns ``joined``, ``invited``
        or ``requested`` (GitHub refused, so the repository admin and the client were asked)."""
        d = self._d
        _available(d)
        record, role = load_for_page(d, actor, project_id)
        me = actor.account_id
        repo = d.store.repository(project_id)
        if repo is None or repo.disconnected_at is not None:
            raise InvalidStateTransitionError("This project has no connected repository yet.")
        if role not in ("lead", "member", "job_developer") or me is None:
            raise ForbiddenError("The repository is for the developers working on the project.")
        if me not in d.store.nda_accepted(project_id, NDA_VERSION):
            raise ForbiddenError("Accept the NDA first, then join the repository.")
        login = d.accounts.github_logins([me]).get(me)
        if login is None:
            message = "Add your GitHub username to your portfolio first."
            raise ValidationError(message, {"github_username": [message]})
        wanted = self._sync.desired(project_id).get(login)
        if wanted is None:
            raise ForbiddenError(
                "This project isn't giving repository access now (it's closed, or your account isn't active)."
            )
        now = d.clock.now()
        status = d.github.membership(repo.installation_id, repo.full_name, login)
        if status != "none":
            state = "joined" if status == "collaborator" else "invited"
            d.store.set_access(project_id, login, wanted, now, state)
            return state
        try:
            invited = d.github.set_collaborator(repo.installation_id, repo.full_name, login, wanted)
        except GitHubRefusedError as exc:
            self._sync.request(project_id, record, repo, login, wanted, str(exc), me)
            return "requested"
        state = "invited" if invited else "joined"
        d.store.set_access(project_id, login, wanted, now, state)
        self._audit(project_id, actor, "access_set", f"{login}: asked to join -> {wanted.value} ({state})")
        return state

    def accept_nda(self, actor: Actor, project_id: int) -> None:
        d = self._d
        assert actor.account_id is not None
        record = d.projects.get(project_id)
        on_job = any(
            g.account_id == actor.account_id and g.live(d.clock.now()) for g in d.store.job_grants(project_id)
        )
        if record is None or not (
            record.team.is_lead(actor.account_id) or record.team.is_member(actor.account_id) or on_job
        ):
            raise ForbiddenError("The NDA is for the developers working in the repository.")
        with d.uow.atomic():
            if d.store.accept_nda(project_id, actor.account_id, NDA_VERSION, d.clock.now()):
                self._audit(project_id, actor, "nda_accepted", f"version {NDA_VERSION}")
            self._sync.schedule(project_id)

    def set_repo_admin(self, actor: Actor, project_id: int, member_id: int, confirm: str) -> None:
        """The Team Lead names a member (or themselves) as repository admin."""
        d = self._d
        record, role = load(d, actor, project_id)
        if role != "lead":
            raise ForbiddenError("Only the Team Lead chooses the repository admin.")
        ensure_second_factor(d, actor)
        ensure_confirmed(record, confirm)
        if not (record.team.is_member(member_id) or record.team.is_lead(member_id)):
            raise ConflictError("Choose someone on the team.")
        repo = d.store.repository(project_id)
        if repo is None:
            raise InvalidStateTransitionError("This project has no repository yet.")
        name = d.names.names([member_id]).get(member_id, "a member")
        with d.uow.atomic():
            d.store.save_repository(replace(repo, repo_admin_account_id=member_id))
            self._audit(project_id, actor, "admin_changed", f"repository admin is now {name}")
            tell(
                d,
                {record.project.owner_account_id, member_id},
                "repo_admin_changed",
                "New repository admin",
                f"{name} now manages the repository for {record.project.details.title}.",
                project_id,
            )
            self._sync.schedule(project_id)

    def sync_now(self, actor: Actor, project_id: int) -> list[str]:
        self._admin_of(actor, project_id)
        return self._sync.run(project_id, actor.account_id)

    # --- Jobs (#195): access for one job, until it ends ---------------------------------------------------

    def grant_job_access(
        self, project_id: int, account_id: int, job_ref: str, branch: str, until: datetime
    ) -> JobGrant:
        """Called by Jobs when a developer takes a job on this project."""
        d = self._d
        with d.uow.atomic():
            grant = d.store.add_job_grant(JobGrant(project_id, account_id, job_ref, branch, until))
            d.store.audit(
                AuditEntry(
                    project_id,
                    None,
                    "job_access_granted",
                    f"job {job_ref} on {branch} until {until.date()}",
                    d.clock.now(),
                )
            )
            self._sync.schedule(project_id)
        return grant

    def end_job_access(self, project_id: int, grant_id: int) -> None:
        """Called by Jobs when the job is approved, expires or the developer leaves it."""
        d = self._d
        with d.uow.atomic():
            d.store.revoke_job_grant(grant_id, d.clock.now())
            d.store.audit(
                AuditEntry(project_id, None, "job_access_ended", f"grant {grant_id}", d.clock.now())
            )
            self._sync.schedule(project_id)

    # --- handover (#186): move a developer project's repository to the client ----------------------------

    def start_transfer(self, actor: Actor, project_id: int, new_owner: str, confirm: str) -> None:
        d = self._d
        repo = self._admin_of(actor, project_id, confirm_with=confirm)
        record, role = load(d, actor, project_id)
        if role != "lead":
            raise ForbiddenError("Only the Team Lead starts a repository transfer.")
        owner = new_owner.strip().removeprefix("@")
        if not owner:
            raise ValidationError("Name the GitHub account to transfer to.", {"new_owner": ["Required."]})
        d.github.transfer(repo.installation_id, repo.full_name, owner)
        with d.uow.atomic():
            d.store.save_repository(replace(repo, transfer_to=owner))
            self._audit(project_id, actor, "transfer_started", f"{repo.full_name} -> {owner}")
            tell(
                d,
                {record.project.owner_account_id},
                "repo_transfer_started",
                "Repository transfer started",
                f"Accept the transfer of {repo.full_name} on GitHub to finish the handover.",
                project_id,
            )
