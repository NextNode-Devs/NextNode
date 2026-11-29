"""Ratings and Team Lead references (A8, #182; NN-35 #98; stakeholder Q4;
Phase 2 decisions of 17 Nov 2026).

- Only on a **client project**, only once it is **Completed** (or archived).
- The **client** rates the **Team Lead** and the **team** as a whole; the
  **Team Lead** rates **each member**. 1 to 5 stars, an optional comment.
- **Once per rater, per person (or the team), per project**; never edited.
- The client's team rating counts toward each member's client average.
- A Team Lead's comment on a member is that member's **Team Lead reference**,
  public on their portfolio; other comments are private to the person rated.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from nextnode.domain.errors import ConflictError, ForbiddenError, InvalidStateTransitionError, ValidationError
from nextnode.domain.projects import Project, ProjectStatus, Team

STARS_MIN, STARS_MAX = 1, 5
COMMENT_MAX = 600


class RatingKind(StrEnum):
    LEAD = "lead"  # the client rates the Team Lead
    TEAM = "team"  # the client rates the team as a whole
    MEMBER = "member"  # the Team Lead rates one member


class RatingSentError(ConflictError):
    code = "RATING_SENT"


@dataclass(frozen=True)
class Target:
    key: str  # "lead", "team" or "member-<id>"
    kind: RatingKind
    account_id: int | None  # None for the team


@dataclass(frozen=True)
class Rating:
    project_id: int
    rater_account_id: int
    rater_type: str  # client | lead
    kind: RatingKind
    ratee_account_id: int | None  # None for the team as a whole
    stars: int
    comment: str
    created_at: datetime
    id: int | None = None

    @classmethod
    def create(
        cls,
        project_id: int,
        rater_id: int,
        rater_type: str,
        target: Target,
        stars: int,
        comment: str,
        at: datetime,
    ) -> Rating:
        text = comment.strip()
        field = f"ratings.{target.key}"
        if not STARS_MIN <= stars <= STARS_MAX:
            raise ValidationError("Choose 1 to 5 stars.", {f"{field}.stars": ["Choose 1 to 5 stars."]})
        if len(text) > COMMENT_MAX:
            message = f"Keep it under {COMMENT_MAX} characters."
            raise ValidationError(message, {f"{field}.comment": [message]})
        return cls(project_id, rater_id, rater_type, target.kind, target.account_id, stars, text, at)


def rater_type_of(project: Project, team: Team, account_id: int | None) -> str | None:
    if account_id is not None and account_id == project.owner_account_id and project.is_client_project:
        return "client"
    if team.is_lead(account_id):
        return "lead"
    return None


def targets_for(project: Project, team: Team, account_id: int | None) -> list[Target]:
    """Who this person rates on this project (empty for members and outsiders)."""
    rater = rater_type_of(project, team, account_id)
    if rater == "client":
        return [Target("lead", RatingKind.LEAD, team.lead_account_id), Target("team", RatingKind.TEAM, None)]
    if rater == "lead":
        return [Target(f"member-{m}", RatingKind.MEMBER, m) for m in team.member_account_ids]
    return []


def ensure_can_rate(project: Project, team: Team, account_id: int | None) -> str:
    if not project.is_client_project:
        raise InvalidStateTransitionError("Ratings are for client projects.")
    if project.status not in (ProjectStatus.COMPLETED, ProjectStatus.ARCHIVED):
        raise InvalidStateTransitionError("Ratings open once every milestone is approved.")
    rater = rater_type_of(project, team, account_id)
    if rater is None:
        raise ForbiddenError("The client and the Team Lead rate; members are rated.")
    return rater
