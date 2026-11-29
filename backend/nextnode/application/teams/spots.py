"""Junior spots (A9, #183; NN-36 #99; stakeholder Q4).

The Team Lead marks some of the team's open spots as junior: meant for a
developer new to NextNode. A junior spot is one of the open spots, never an
extra one, so as spots fill fewer can be junior. Whether only new talent may
take a junior spot is still the Team Lead's decision; the API doesn't refuse
anyone yet.
"""

from __future__ import annotations

from dataclasses import dataclass

from nextnode.application.ports import Actor
from nextnode.application.teams.deps import TeamDeps, require_account
from nextnode.domain.errors import NotFoundError
from nextnode.domain.teams import Team


@dataclass(frozen=True)
class SpotView:
    number: int
    type: str  # standard | junior


@dataclass(frozen=True)
class SpotsView:
    """Planned ``GET /api/teams/{id}/spots/``, served per project."""

    project_id: int
    open_spots: int
    junior_spots: int
    spots: list[SpotView]  # the first ``junior_spots`` are junior
    can_edit: bool  # the Team Lead of a recruiting team

    @classmethod
    def of(cls, project_id: int, team: Team, actor_id: int | None) -> SpotsView:
        junior = team.junior_open_spots
        spots = [SpotView(n + 1, "junior" if n < junior else "standard") for n in range(team.open_spots)]
        can_edit = team.is_lead(actor_id) and team.open_spots > 0
        return cls(project_id, team.open_spots, junior, spots, can_edit)


class GetSpots:
    """Anyone signed in sees how many open spots are junior (the project page)."""

    def __init__(self, deps: TeamDeps) -> None:
        self._d = deps

    def execute(self, actor: Actor, project_id: int) -> SpotsView:
        require_account(actor)
        record = self._d.projects.get(project_id)
        if record is None:
            raise NotFoundError("Project not found.")
        return SpotsView.of(project_id, record.team, actor.account_id)


class SetJuniorSpots:
    def __init__(self, deps: TeamDeps) -> None:
        self._d = deps

    def execute(self, actor: Actor, project_id: int, count: int) -> SpotsView:
        require_account(actor)
        with self._d.uow.atomic():
            team = self._d.lock_team(project_id)
            marked = team.with_junior_spots(actor.account_id, count)
            self._d.projects.save_team(marked)
            return SpotsView.of(project_id, marked, actor.account_id)
