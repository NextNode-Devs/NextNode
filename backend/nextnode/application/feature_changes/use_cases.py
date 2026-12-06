"""Feature changes after signing (NN-46, #189): the Features tab on a client project.

The client proposes adding or removing a requirement; the Team Lead accepts
(the revised offer that follows is Planned) or declines with a reason. The
client, the Team Lead and the approved members see every change; anyone else
gets "not found", whatever the id. A change is "New" for a viewer until they
open it. Every write locks the project first, like the start gate.
"""

from __future__ import annotations

from dataclasses import dataclass

from nextnode.application.conversations.ports import AccountNames, Clock
from nextnode.application.feature_changes.dto import FeatureBoardView, FeatureChangeView
from nextnode.application.feature_changes.ports import FeatureChangeStore
from nextnode.application.ports import Actor, Notification, NotificationCategory, NotificationSender
from nextnode.application.projects.ports import ProjectRecord, ProjectRepository, UnitOfWork
from nextnode.domain.errors import DomainError, NotFoundError
from nextnode.domain.feature_changes import FeatureChange, FeatureChangeKind, ensure_takes_changes

PROJECT_NOT_FOUND = "We couldn't find that project."
CHANGE_NOT_FOUND = "We couldn't find that feature change."
KIND = "feature_change"
_WHAT = {FeatureChangeKind.ADD: "add", FeatureChangeKind.REMOVE: "remove"}


@dataclass(frozen=True)
class FeatureChangeDeps:
    projects: ProjectRepository
    store: FeatureChangeStore
    names: AccountNames
    notifications: NotificationSender
    clock: Clock
    uow: UnitOfWork


def role_of(record: ProjectRecord, actor: Actor) -> str | None:
    """client, lead or member on a client project; ``None`` for anyone else."""
    if not record.project.is_client_project:
        return None
    if record.team.is_lead(actor.account_id):
        return "lead"
    if record.team.is_member(actor.account_id):
        return "member"
    if actor.account_id is not None and actor.account_id == record.project.owner_account_id:
        return "client"
    return None


def _link(project_id: int) -> str:
    return f"/projects/{project_id}/features"


class _FeatureChanges:
    def __init__(self, deps: FeatureChangeDeps) -> None:
        self._d = deps

    def _load(
        self, actor: Actor, project_id: int | None, *, lock: bool, missing: str
    ) -> tuple[ProjectRecord, str]:
        projects = self._d.projects
        record = None
        if project_id is not None:
            record = projects.get_for_update(project_id) if lock else projects.get(project_id)
        role = role_of(record, actor) if record else None
        if record is None or role is None:
            raise NotFoundError(missing)
        return record, role

    def _views(self, actor: Actor, changes: list[FeatureChange]) -> list[FeatureChangeView]:
        ids = sorted(
            {c.proposed_by_account_id for c in changes} | {c.decided_by_account_id or 0 for c in changes}
        )
        names = self._d.names.names([i for i in ids if i])
        assert actor.account_id is not None
        seen = self._d.store.seen(actor.account_id, [c.id for c in changes if c.id is not None])
        return [FeatureChangeView.of(c, names, seen) for c in changes]

    def _board(self, actor: Actor, record: ProjectRecord, role: str) -> FeatureBoardView:
        project = record.project
        assert project.id is not None
        try:
            ensure_takes_changes(project)
            takes, closed = True, None
        except DomainError as refused:
            takes, closed = False, refused.message
        changes = self._views(actor, self._d.store.for_project(project.id))
        return FeatureBoardView(
            project_id=project.id,
            viewer_role=role,
            takes_changes=takes,
            closed_message=closed,
            can_propose=takes and role == "client",
            can_decide=takes and role == "lead",
            new_count=sum(1 for c in changes if c.is_new),
            changes=changes,
        )

    def _view(self, actor: Actor, change: FeatureChange) -> FeatureChangeView:
        return self._views(actor, [change])[0]

    def _notify(self, to: list[int], title: str, body: str, project_id: int) -> None:
        for account_id in to:
            self._d.notifications.send(
                Notification(account_id, NotificationCategory.PROJECTS, KIND, title, body, _link(project_id))
            )


class GetFeatureBoard(_FeatureChanges):
    """The Features tab: every change on the project, newest first."""

    def execute(self, actor: Actor, project_id: int) -> FeatureBoardView:
        record, role = self._load(actor, project_id, lock=False, missing=PROJECT_NOT_FOUND)
        return self._board(actor, record, role)


class ProposeFeatureChange(_FeatureChanges):
    """The client asks to add or remove a requirement. The Lead and members are told."""

    def execute(self, actor: Actor, project_id: int, kind: FeatureChangeKind, text: str) -> FeatureChangeView:
        d = self._d
        with d.uow.atomic():
            record, _ = self._load(actor, project_id, lock=True, missing=PROJECT_NOT_FOUND)
            assert actor.account_id is not None
            now = d.clock.now()
            change = d.store.add(FeatureChange.propose(record.project, actor.account_id, kind, text, now))
            assert change.id is not None
            d.store.mark_seen(change.id, actor.account_id, now)  # the client wrote it
            team = record.team
            to = [i for i in (team.lead_account_id, *team.member_account_ids) if i is not None]
            title = f"{record.owner_name} asked to {_WHAT[kind]} a feature"
            self._notify(to, title, f"{record.project.details.title}: {change.text}", project_id)
            return self._view(actor, change)


class _Decide(_FeatureChanges):
    def _decide(self, actor: Actor, change_id: int, reason: str) -> FeatureChangeView:
        d = self._d
        with d.uow.atomic():
            record, _ = self._load(actor, d.store.project_of(change_id), lock=True, missing=CHANGE_NOT_FOUND)
            change = d.store.get(change_id, lock=True)
            if change is None:
                raise NotFoundError(CHANGE_NOT_FOUND)
            assert actor.account_id is not None
            now = d.clock.now()
            decided = self._apply(change, record, actor.account_id, reason, now)
            saved = d.store.save(decided)
            d.store.mark_seen(change_id, actor.account_id, now)  # deciding means the Lead opened it
            self._tell_client(record, saved)
            return self._view(actor, saved)

    def _apply(
        self, change: FeatureChange, record: ProjectRecord, actor_id: int, reason: str, now
    ) -> FeatureChange:
        raise NotImplementedError

    def _tell_client(self, record: ProjectRecord, change: FeatureChange) -> None:
        raise NotImplementedError


class AcceptFeatureChange(_Decide):
    def execute(self, actor: Actor, change_id: int) -> FeatureChangeView:
        return self._decide(actor, change_id, "")

    def _apply(self, change, record, actor_id, reason, now):
        return change.accept(record.project, record.team.lead_account_id, actor_id, now)

    def _tell_client(self, record, change):
        lead = record.lead_name or "The Team Lead"
        body = f"{change.text} A revised offer is planned."
        self._notify(
            [record.project.owner_account_id], f"{lead} accepted your change", body, change.project_id
        )


class DeclineFeatureChange(_Decide):
    def execute(self, actor: Actor, change_id: int, reason: str) -> FeatureChangeView:
        return self._decide(actor, change_id, reason)

    def _apply(self, change, record, actor_id, reason, now):
        return change.decline(record.project, record.team.lead_account_id, actor_id, reason, now)

    def _tell_client(self, record, change):
        lead = record.lead_name or "The Team Lead"
        body = f"{change.text} Reason: {change.decline_reason}"
        self._notify(
            [record.project.owner_account_id], f"{lead} declined your change", body, change.project_id
        )


class OpenFeatureChange(_FeatureChanges):
    """The viewer opened a change's card: it stops being "New" for them only."""

    def execute(self, actor: Actor, change_id: int) -> FeatureChangeView:
        d = self._d
        self._load(actor, d.store.project_of(change_id), lock=False, missing=CHANGE_NOT_FOUND)
        change = d.store.get(change_id)
        if change is None:
            raise NotFoundError(CHANGE_NOT_FOUND)
        assert actor.account_id is not None
        d.store.mark_seen(change_id, actor.account_id, d.clock.now())
        return self._view(actor, change)
