"""Django adapter for A8's ``RatingStore`` (#182). ORM models never leave this module."""

from __future__ import annotations

from django.db import IntegrityError, transaction

from nextnode.application.ratings.ports import Reference, Stat
from nextnode.domain.ratings import Rating, RatingKind, RatingSentError
from nextnode.infrastructure.persistence.models import TeamMembershipModel
from nextnode.infrastructure.persistence.rating_models import RatingModel

M = TeamMembershipModel


def _to_rating(row: RatingModel) -> Rating:
    return Rating(
        project_id=row.project_id,
        rater_account_id=row.rater_id,
        rater_type=row.rater_type,
        kind=RatingKind(row.kind),
        ratee_account_id=row.ratee_id,
        stars=row.stars,
        comment=row.comment,
        created_at=row.created_at,
        id=row.id,
    )


def _stat(stars: list[int]) -> Stat:
    if not stars:
        return Stat(None, 0)
    # Halves round up, like the browser's Math.round(x * 10) / 10.
    return Stat(int(sum(stars) * 10 / len(stars) + 0.5) / 10, len(stars))


class DjangoRatingStore:
    def for_project(self, project_id: int) -> list[Rating]:
        return [_to_rating(row) for row in RatingModel.objects.filter(project_id=project_id)]

    def add_many(self, ratings: list[Rating]) -> None:
        try:
            with transaction.atomic():
                RatingModel.objects.bulk_create(
                    RatingModel(
                        project_id=r.project_id,
                        rater_id=r.rater_account_id,
                        rater_type=r.rater_type,
                        kind=r.kind.value,
                        ratee_id=r.ratee_account_id,
                        stars=r.stars,
                        comment=r.comment,
                        created_at=r.created_at,
                    )
                    for r in ratings
                )
        except IntegrityError:
            raise RatingSentError("These ratings were already sent. Ratings can't be changed.") from None

    def summary(self, account_id: int) -> tuple[Stat, Stat]:
        # The client's team rating counts for each member still on that team (not those who left).
        member_of = (
            M.objects.filter(account_id=account_id, status=M.Status.APPROVED)
            .exclude(role=M.Role.LEAD)
            .values("team__project_id")
        )
        from_clients = list(
            RatingModel.objects.filter(rater_type="client", ratee_id=account_id).values_list(
                "stars", flat=True
            )
        ) + list(
            RatingModel.objects.filter(
                rater_type="client", kind="team", project_id__in=member_of
            ).values_list("stars", flat=True)
        )
        from_leads = list(
            RatingModel.objects.filter(rater_type="lead", ratee_id=account_id).values_list("stars", flat=True)
        )
        return _stat(from_clients), _stat(from_leads)

    def references(self, account_id: int) -> list[Reference]:
        rows = (
            RatingModel.objects.filter(kind="member", ratee_id=account_id)
            .exclude(comment="")
            .select_related("rater", "project")
            .order_by("-created_at", "-id")
        )
        return [
            Reference(
                row.id, account_id, row.rater.display_name, row.project.title, row.comment, row.created_at
            )
            for row in rows
        ]
