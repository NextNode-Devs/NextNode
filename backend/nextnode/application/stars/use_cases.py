"""Client stars (NN-44, #187). A client stars or unstars a developer project;
both are idempotent and return the new count. Project responses read the
counts through ``StarCounts`` (``application/projects/ports.py``)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from nextnode.application.conversations.ports import Clock
from nextnode.application.ports import Actor
from nextnode.application.projects.ports import ProjectRepository, StarCounts, UnitOfWork
from nextnode.domain.errors import NotFoundError
from nextnode.domain.projects.stars import ensure_can_star

PROJECT_NOT_FOUND = "We couldn't find that project."


class StarStore(StarCounts, Protocol):
    def add(self, project_id: int, account_id: int, at: datetime) -> None:
        """Does nothing when the client already starred the project."""
        ...

    def remove(self, project_id: int, account_id: int) -> None: ...


@dataclass(frozen=True)
class StarView:
    project_id: int
    star_count: int
    starred_by_me: bool


@dataclass(frozen=True)
class StarDeps:
    projects: ProjectRepository
    store: StarStore
    clock: Clock
    uow: UnitOfWork


class Stars:
    def __init__(self, deps: StarDeps) -> None:
        self._d = deps

    def _check(self, actor: Actor, project_id: int) -> int:
        record = self._d.projects.get(project_id)
        if record is None or actor.account_id is None:
            raise NotFoundError(PROJECT_NOT_FOUND)
        ensure_can_star(actor.role, record.project)
        return actor.account_id

    def _view(self, project_id: int, account_id: int) -> StarView:
        count = self._d.store.counts([project_id]).get(project_id, 0)
        mine = project_id in self._d.store.starred(account_id, [project_id])
        return StarView(project_id, count, mine)

    def star(self, actor: Actor, project_id: int) -> StarView:
        with self._d.uow.atomic():
            account_id = self._check(actor, project_id)
            self._d.store.add(project_id, account_id, self._d.clock.now())
        return self._view(project_id, account_id)

    def unstar(self, actor: Actor, project_id: int) -> StarView:
        with self._d.uow.atomic():
            account_id = self._check(actor, project_id)
            self._d.store.remove(project_id, account_id)
        return self._view(project_id, account_id)
