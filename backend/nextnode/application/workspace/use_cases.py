"""Workspace extras (NN-53, #194; Isabella's NN-15b #92 and NN-41 #93 screens).

- **Meetings:** the client and the Team Lead add and remove meeting links
  (Team Lead decision, 20 Nov 2026); members read them.
- **Updates feed:** anyone on the project posts; each post records the
  milestone in progress, so the feed groups by milestone.
- **Confidential:** the project's owner switches it; a confidential project
  never appears on a portfolio (A7 reads the flag live).
Outsiders get 404.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime
from typing import Protocol

from nextnode.application.conversations.ports import AccountNames, Clock
from nextnode.application.milestones.ports import MilestoneStore
from nextnode.application.milestones.use_cases import role_of
from nextnode.application.ports import Actor, Notification, NotificationCategory, NotificationSender
from nextnode.application.projects.ports import ProjectRecord, ProjectRepository, UnitOfWork
from nextnode.domain.errors import ForbiddenError, NotFoundError
from nextnode.domain.projects.workspace import MeetingSchedule, ProjectUpdate, VideoLink
from nextnode.domain.start_gate import MilestoneStatus

PROJECT_NOT_FOUND = "We couldn't find that project."


class WorkspaceStore(Protocol):
    def links(self, project_id: int) -> list[VideoLink]: ...

    def add_link(self, link: VideoLink) -> VideoLink: ...

    def remove_link(self, project_id: int, link_id: int) -> bool: ...

    def updates(self, project_id: int) -> list[ProjectUpdate]:
        """Newest first."""
        ...

    def add_update(self, update: ProjectUpdate) -> ProjectUpdate: ...

    def latest_updates(self, project_ids: list[int]) -> dict[int, ProjectUpdate]: ...


@dataclass(frozen=True)
class WorkspaceDeps:
    projects: ProjectRepository
    store: WorkspaceStore
    milestones: MilestoneStore
    names: AccountNames
    notifications: NotificationSender
    clock: Clock
    uow: UnitOfWork


@dataclass(frozen=True)
class MeetingDraft:
    title: str
    url: str
    kind: str
    starts_at: datetime | None = None
    days: list[str] | None = None
    time: str | None = None


def _person(account_id: int, names: dict[int, str], role: str | None = None) -> dict:
    person = {"account_id": account_id, "display_name": names.get(account_id, "")}
    return person if role is None else {**person, "role": role}


def link_view(link: VideoLink, names: dict[int, str]) -> dict:
    """The frontend's ``VideoLink``."""
    s = link.schedule
    schedule = (
        {"kind": "once", "starts_at": s.starts_at.isoformat() if s.starts_at else None}
        if s.kind == "once"
        else {"kind": "weekly", "days": list(s.days), "time": s.time}
    )
    return {
        "id": link.id,
        "project_id": link.project_id,
        "title": link.title,
        "url": link.url,
        "schedule": schedule,
        "added_by": _person(link.added_by_account_id, names),
        "created_at": link.created_at.isoformat(),
    }


def update_view(update: ProjectUpdate, names: dict[int, str]) -> dict:
    """The frontend's ``ProjectUpdate``."""
    return {
        "id": update.id,
        "project_id": update.project_id,
        "author": _person(update.author_account_id, names, update.author_role),
        "body": update.body,
        "created_at": update.created_at.isoformat(),
        "milestone_sequence": update.milestone_sequence,
    }


class Workspace:
    def __init__(self, deps: WorkspaceDeps) -> None:
        self._d = deps

    def _load(self, actor: Actor, project_id: int, *, lock: bool = False) -> tuple[ProjectRecord, str]:
        record = (self._d.projects.get_for_update if lock else self._d.projects.get)(project_id)
        role = role_of(record, actor) if record else None
        if record is None or role is None:
            raise NotFoundError(PROJECT_NOT_FOUND)
        return record, role

    # --- meetings -----------------------------------------------------------------------------

    def meetings(self, actor: Actor, project_id: int) -> dict:
        _, role = self._load(actor, project_id)
        links = self._d.store.links(project_id)
        names = self._d.names.names(sorted({link.added_by_account_id for link in links}))
        return {
            "results": [link_view(link, names) for link in links],
            "can_manage": role in ("client", "lead"),
        }

    def add_meeting(self, actor: Actor, project_id: int, draft: MeetingDraft) -> dict:
        d = self._d
        with d.uow.atomic():
            record, role = self._load(actor, project_id, lock=True)
            if role not in ("client", "lead"):
                raise ForbiddenError("The client and the Team Lead add meetings.")
            assert actor.account_id is not None
            schedule = MeetingSchedule.create(draft.kind, draft.starts_at, draft.days, draft.time)
            link = d.store.add_link(
                VideoLink.create(
                    project_id, draft.title, draft.url, schedule, actor.account_id, d.clock.now()
                )
            )
            team = record.team
            people: set[int | None] = {team.lead_account_id, *team.member_account_ids}
            if record.project.is_client_project:
                people.add(record.project.owner_account_id)
            for person in people - {actor.account_id, None}:
                assert person is not None
                d.notifications.send(
                    Notification(
                        person,
                        NotificationCategory.PROJECTS,
                        "meeting_added",
                        "New meeting link",
                        f"{link.title} was added to {record.project.details.title}.",
                        f"/projects/{project_id}/meetings",
                    )
                )
        return self.meetings(actor, project_id)

    def remove_meeting(self, actor: Actor, project_id: int, link_id: int) -> dict:
        with self._d.uow.atomic():
            _, role = self._load(actor, project_id, lock=True)
            if role not in ("client", "lead"):
                raise ForbiddenError("The client and the Team Lead remove meetings.")
            if not self._d.store.remove_link(project_id, link_id):
                raise NotFoundError("We couldn't find that meeting.")
        return self.meetings(actor, project_id)

    # --- updates --------------------------------------------------------------------------------

    def updates(self, actor: Actor, project_id: int) -> list[dict]:
        self._load(actor, project_id)
        posts = self._d.store.updates(project_id)
        names = self._d.names.names(sorted({p.author_account_id for p in posts}))
        return [update_view(post, names) for post in posts]

    def post_update(self, actor: Actor, project_id: int, body: str) -> list[dict]:
        d = self._d
        with d.uow.atomic():
            _, role = self._load(actor, project_id, lock=True)
            assert actor.account_id is not None
            working = [
                m.sequence
                for m in d.milestones.accepted_plan(project_id)
                if m.status in (MilestoneStatus.IN_PROGRESS, MilestoneStatus.UNDER_REVIEW)
            ]
            post = ProjectUpdate.create(
                project_id, actor.account_id, role, body, working[0] if working else None, d.clock.now()
            )
            d.store.add_update(post)
        return self.updates(actor, project_id)

    def latest_updates(self, project_ids: list[int]) -> dict[int, dict]:
        """The dashboard's ``latest_update`` per project (A5)."""
        latest = self._d.store.latest_updates(project_ids)
        names = self._d.names.names(sorted({u.author_account_id for u in latest.values()}))
        return {pid: update_view(u, names) for pid, u in latest.items()}

    # --- confidential ----------------------------------------------------------------------------

    def set_confidential(self, actor: Actor, project_id: int, confidential: bool) -> dict:
        d = self._d
        with d.uow.atomic():
            record, _ = self._load(actor, project_id, lock=True)
            if actor.account_id != record.project.owner_account_id:
                raise ForbiddenError("Only the project's owner can change whether it's confidential.")
            d.projects.save(replace(record.project, confidential=confidential))
        return {"project_id": project_id, "confidential": confidential}
