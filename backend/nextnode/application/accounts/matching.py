"""Developer matches for Hire Devs (A6, #180; NN-33 #91).

``GET /api/projects/{id}/developer-matches/`` scores every developer who
could join against the project's tech stack, on the server. Only the
project's Team Lead asks, because they're the one choosing. People already
on the team, and deactivated or deleted accounts (A0, left out by the directory),
are not listed. The same filters as the directory apply, plus new talent.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from nextnode.application.accounts.directory import DeveloperCardView, DeveloperSearch, parse_query
from nextnode.application.accounts.dto import SkillView
from nextnode.application.conversations.ports import Clock
from nextnode.application.ports import Actor
from nextnode.application.projects.ports import ProjectRepository
from nextnode.domain.accounts import is_new_talent
from nextnode.domain.accounts.match import SUGGESTION_LIMIT, MatchScore, rank_key, score_match
from nextnode.domain.errors import ForbiddenError, NotFoundError, ValidationError

BATCH = 100
MAX_CANDIDATES = 500  # a ceiling for one request; the prototype's pool is far smaller


@dataclass(frozen=True)
class MatchScoreView:
    """The frontend's ``MatchScore``."""

    score: int
    required_count: int
    matched_skills: list[SkillView]
    missing_skills: list[SkillView]
    is_available: bool
    reason: str

    @classmethod
    def of(cls, match: MatchScore) -> MatchScoreView:
        return cls(
            match.score,
            match.required_count,
            [SkillView.of(s) for s in match.matched_skills],
            [SkillView.of(s) for s in match.missing_skills],
            match.is_available,
            match.reason,
        )


@dataclass(frozen=True)
class DeveloperMatchView:
    developer: DeveloperCardView
    match: MatchScoreView


@dataclass(frozen=True)
class DeveloperMatchesView:
    project_id: int
    required_skills: list[SkillView]
    results: list[DeveloperMatchView]  # best match first
    # The "Suggested for your team" panel: the best few with at least one required skill.
    suggested_account_ids: list[int]
    # A9 follow-up: with junior spots open, the best few new-talent developers come first for them.
    junior_spots_open: int = 0
    suggested_for_junior_account_ids: list[int] = field(default_factory=list)


def _flag(value: str | None, name: str) -> bool:
    flag = (value or "").strip().lower()
    if flag not in ("", "true"):
        raise ValidationError(f"Unknown {name} filter.", {name: ['Use "true" or leave it out.']})
    return flag == "true"


class ListDeveloperMatches:
    def __init__(self, projects: ProjectRepository, search: DeveloperSearch, clock: Clock) -> None:
        self._projects = projects
        self._search = search
        self._clock = clock

    def execute(
        self,
        actor: Actor,
        project_id: int,
        *,
        q: str | None = None,
        skills: str | None = None,
        available: str | None = None,
        new_talent: str | None = None,
    ) -> DeveloperMatchesView:
        record = self._projects.get(project_id)
        if record is None:
            raise NotFoundError("Project not found.")
        if not record.team.is_lead(actor.account_id):
            raise ForbiddenError("Only this project's Team Lead can see developer matches.")
        query = parse_query(q, skills, available, None)
        only_new = _flag(new_talent, "new_talent")
        on_team = {record.team.lead_account_id, *record.team.member_account_ids}
        required = record.project.details.tech_stack
        now = self._clock.now()

        scored: list[tuple[tuple, DeveloperMatchView]] = []
        offset = 0
        while offset < MAX_CANDIDATES:
            page = self._search.search(query, offset=offset, limit=BATCH)
            for found in page.developers:
                if found.account_id in on_team or (only_new and not is_new_talent(found.joined_at, now)):
                    continue
                profile = found.portfolio.profile
                match = score_match(required, profile.skills, found.portfolio.is_available)
                card = DeveloperCardView.of(found, now)
                scored.append(
                    (
                        rank_key(match, found.display_name, found.account_id),
                        DeveloperMatchView(card, MatchScoreView.of(match)),
                    )
                )
            offset += BATCH
            if offset >= page.total:
                break

        ranked = [view for _, view in sorted(scored, key=lambda pair: pair[0])]
        suggested = [v.developer.account_id for v in ranked if v.match.matched_skills][:SUGGESTION_LIMIT]
        junior_open = record.team.junior_open_spots
        for_junior = (
            [v.developer.account_id for v in ranked if v.developer.is_new_talent and v.match.matched_skills][
                :SUGGESTION_LIMIT
            ]
            if junior_open
            else []
        )
        return DeveloperMatchesView(
            project_id, [SkillView.of(s) for s in required], ranked, suggested, junior_open, for_junior
        )
