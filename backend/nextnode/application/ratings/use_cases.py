"""Ratings and Team Lead references (A8, #182; NN-35 #98)."""

from __future__ import annotations

from dataclasses import asdict, dataclass

from nextnode.application.conversations.ports import AccountNames, Clock
from nextnode.application.milestones.use_cases import role_of
from nextnode.application.ports import Actor, Notification, NotificationCategory, NotificationSender
from nextnode.application.projects.ports import ProjectRecord, ProjectRepository, UnitOfWork
from nextnode.application.ratings.ports import RatingStore
from nextnode.domain.errors import ForbiddenError, NotFoundError, ValidationError
from nextnode.domain.projects import ProjectStatus
from nextnode.domain.ratings import Rating, RatingKind, RatingSentError, ensure_can_rate, targets_for

PROJECT_NOT_FOUND = "We couldn't find that project."


@dataclass(frozen=True)
class TargetView:
    """The frontend's ``RatingTarget``."""

    key: str
    kind: str
    name: str
    account_id: int | None


@dataclass(frozen=True)
class SentView:
    key: str
    stars: int
    comment: str
    created_at: str


@dataclass(frozen=True)
class RatingsPageView:
    project_id: int
    viewer_role: str  # client | lead | member
    open: bool  # the project is Completed or archived
    can_rate: bool  # open, a rater, and not sent yet
    targets: list[TargetView]
    sent: list[SentView]  # what the viewer already sent (never editable)
    rated_by: list[str]  # for a member: who rates them ("the client", "the Team Lead")


@dataclass(frozen=True)
class RatingDraft:
    key: str
    stars: int
    comment: str = ""


@dataclass(frozen=True)
class RatingDeps:
    projects: ProjectRepository
    store: RatingStore
    names: AccountNames
    notifications: NotificationSender
    clock: Clock
    uow: UnitOfWork


def _key(rating: Rating) -> str:
    return f"member-{rating.ratee_account_id}" if rating.kind is RatingKind.MEMBER else rating.kind.value


class Ratings:
    def __init__(self, deps: RatingDeps) -> None:
        self._d = deps

    def _load(self, actor: Actor, project_id: int, *, lock: bool = False) -> tuple[ProjectRecord, str]:
        record = (self._d.projects.get_for_update if lock else self._d.projects.get)(project_id)
        role = role_of(record, actor) if record else None
        if record is None or role is None or not record.project.is_client_project:
            raise NotFoundError(PROJECT_NOT_FOUND)
        return record, role

    def page(self, actor: Actor, project_id: int) -> RatingsPageView:
        record, role = self._load(actor, project_id)
        project, team = record.project, record.team
        targets = targets_for(project, team, actor.account_id)
        names = self._d.names.names([t.account_id for t in targets if t.account_id is not None])
        mine = [r for r in self._d.store.for_project(project_id) if r.rater_account_id == actor.account_id]
        is_open = project.status in (ProjectStatus.COMPLETED, ProjectStatus.ARCHIVED)
        return RatingsPageView(
            project_id=project_id,
            viewer_role=role,
            open=is_open,
            can_rate=is_open and bool(targets) and not mine,
            targets=[
                TargetView(
                    t.key,
                    t.kind.value,
                    "The team" if t.account_id is None else names.get(t.account_id, ""),
                    t.account_id,
                )
                for t in targets
            ],
            sent=[SentView(_key(r), r.stars, r.comment, r.created_at.isoformat()) for r in mine],
            rated_by=["the client", "the Team Lead"]
            if role == "member"
            else (["the client"] if role == "lead" else []),
        )

    def send(self, actor: Actor, project_id: int, drafts: list[RatingDraft]) -> RatingsPageView:
        """Every target at once, once; ratings are never edited."""
        d = self._d
        with d.uow.atomic():
            record, _ = self._load(actor, project_id, lock=True)
            project, team = record.project, record.team
            rater = ensure_can_rate(project, team, actor.account_id)
            assert actor.account_id is not None
            if any(r.rater_account_id == actor.account_id for r in d.store.for_project(project_id)):
                raise RatingSentError(
                    "You've already sent your ratings for this project. Ratings can't be changed."
                )
            targets = {t.key: t for t in targets_for(project, team, actor.account_id)}
            given = {draft.key: draft for draft in drafts}
            missing = [key for key in targets if key not in given]
            unknown = [key for key in given if key not in targets]
            if missing or unknown:
                fields = {f"ratings.{k}": ["Rate this too."] for k in missing}
                fields |= {f"ratings.{k}": ["There's no one to rate by that name."] for k in unknown}
                raise ValidationError("Rate everyone on the list, once each.", fields)
            now = d.clock.now()
            ratings = [
                Rating.create(
                    project_id, actor.account_id, rater, targets[k], given[k].stars, given[k].comment, now
                )
                for k in targets
            ]
            d.store.add_many(ratings)
            title = project.details.title
            people = {r.ratee_account_id for r in ratings if r.ratee_account_id is not None}
            if any(r.ratee_account_id is None for r in ratings):  # the team rating reaches every member
                people |= set(team.member_account_ids)
            for person in people:
                d.notifications.send(
                    Notification(
                        person,
                        NotificationCategory.PROJECTS,
                        "rating_received",
                        "You were rated",
                        f"You have a new rating for {title}.",
                        f"/developers/{person}",
                    )
                )
            return self.page(actor, project_id)

    # --- portfolios -------------------------------------------------------------------------------

    def summary(self, actor: Actor, account_id: int) -> dict:
        """The frontend's ``RatingSummary``; anyone signed in."""
        if actor.account_id is None:
            raise ForbiddenError("Finish setting up your account first.")
        clients, leads = self._d.store.summary(account_id)
        return {"account_id": account_id, "from_clients": asdict(clients), "from_leads": asdict(leads)}

    def references(self, actor: Actor, account_id: int) -> list[dict]:
        """The frontend's ``TeamLeadReference``s, public on the portfolio."""
        if actor.account_id is None:
            raise ForbiddenError("Finish setting up your account first.")
        return [
            {**asdict(ref), "written_at": ref.written_at.isoformat()}
            for ref in self._d.store.references(account_id)
        ]
