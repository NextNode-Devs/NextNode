"""Django adapters for interest requests and handover (NN-43, #186). ORM models
never leave this module."""

from __future__ import annotations

from uuid import UUID

from django.db import IntegrityError, transaction
from django.db.models import Max

from nextnode.domain.errors import ConflictError
from nextnode.domain.interest import Handover, HandoverStatus, InterestRequest, InterestStatus
from nextnode.domain.projects import Project
from nextnode.infrastructure.persistence.interest_models import HandoverModel, InterestRequestModel
from nextnode.infrastructure.persistence.models import (
    ConversationModel,
    ConversationParticipantModel,
    ProjectModel,
)

LIVE = ("pending", "accepted")


def _to_request(row: InterestRequestModel) -> InterestRequest:
    return InterestRequest(
        id=row.id,
        project_id=row.project_id,
        client_account_id=row.client_id,
        developer_account_id=row.developer_id,
        message=row.message,
        status=InterestStatus(row.status),
        lead_requested=row.lead_requested,
        conversation_id=row.conversation_id,
        created_at=row.created_at,
        decided_at=row.decided_at,
    )


def _to_handover(row: HandoverModel) -> Handover:
    return Handover(
        id=row.id,
        project_id=row.project_id,
        interest_id=row.interest_id,
        lead_account_id=row.lead_id,
        client_account_id=row.client_id,
        price_cents=row.price_cents,
        status=HandoverStatus(row.status),
        offered_at=row.offered_at,
        decided_at=row.decided_at,
    )


class DjangoInterestStore:
    def add(self, request: InterestRequest) -> InterestRequest:
        try:
            with transaction.atomic():
                row = InterestRequestModel.objects.create(
                    project_id=request.project_id,
                    client_id=request.client_account_id,
                    developer_id=request.developer_account_id,
                    message=request.message,
                    status=request.status.value,
                    created_at=request.created_at,
                )
        except IntegrityError:
            raise ConflictError("You already contacted this team about this project.") from None
        return _to_request(row)

    def get(self, interest_id: int) -> InterestRequest | None:
        row = InterestRequestModel.objects.filter(pk=interest_id).first()
        return _to_request(row) if row else None

    def get_for_update(self, interest_id: int) -> InterestRequest | None:
        row = InterestRequestModel.objects.select_for_update().filter(pk=interest_id).first()
        return _to_request(row) if row else None

    def save(self, request: InterestRequest) -> None:
        InterestRequestModel.objects.filter(pk=request.id).update(
            status=request.status.value,
            lead_requested=request.lead_requested,
            conversation_id=request.conversation_id,
            decided_at=request.decided_at,
        )

    def live_for(self, project_id: int, client_account_id: int) -> InterestRequest | None:
        row = InterestRequestModel.objects.filter(
            project_id=project_id, client_id=client_account_id, status__in=LIVE
        ).first()
        return _to_request(row) if row else None

    def for_project(self, project_id: int) -> list[InterestRequest]:
        return [_to_request(row) for row in InterestRequestModel.objects.filter(project_id=project_id)]


class DjangoHandoverStore:
    def add(self, handover: Handover) -> Handover:
        try:
            with transaction.atomic():
                row = HandoverModel.objects.create(
                    project_id=handover.project_id,
                    interest_id=handover.interest_id,
                    lead_id=handover.lead_account_id,
                    client_id=handover.client_account_id,
                    price_cents=handover.price_cents,
                    status=handover.status.value,
                    offered_at=handover.offered_at,
                )
        except IntegrityError:
            raise ConflictError(
                "This project is already offered to a client. Withdraw that offer first."
            ) from None
        return _to_handover(row)

    def get(self, handover_id: int) -> Handover | None:
        row = HandoverModel.objects.filter(pk=handover_id).first()
        return _to_handover(row) if row else None

    def get_for_update(self, handover_id: int) -> Handover | None:
        row = HandoverModel.objects.select_for_update().filter(pk=handover_id).first()
        return _to_handover(row) if row else None

    def save(self, handover: Handover) -> None:
        HandoverModel.objects.filter(pk=handover.id).update(
            status=handover.status.value, decided_at=handover.decided_at
        )

    def latest_for_interest(self, interest_id: int) -> Handover | None:
        row = HandoverModel.objects.filter(interest_id=interest_id).first()  # newest first
        return _to_handover(row) if row else None

    def offered_for(self, project_id: int) -> Handover | None:
        row = HandoverModel.objects.filter(project_id=project_id, status="offered").first()
        return _to_handover(row) if row else None


class DjangoProjectOwnership:
    def hand_over(self, project: Project) -> None:
        # One update, so the "client projects have a budget" constraint holds throughout.
        ProjectModel.objects.filter(pk=project.id).update(
            kind=project.kind.value,
            owner_id=project.owner_account_id,
            status=project.status.value,
            proposed_budget_cents=project.details.proposed_budget_cents,
        )


class DjangoConversationMembers:
    def add(self, conversation_id: UUID, account_id: int) -> None:
        chat = ConversationModel.objects.filter(pk=conversation_id).first()
        if chat is None:
            return
        people = ConversationParticipantModel.objects.filter(conversation=chat)
        if people.filter(account_id=account_id).exists():
            return
        position = (people.aggregate(p=Max("position"))["p"] or 0) + 1
        ConversationParticipantModel.objects.create(
            conversation=chat, account_id=account_id, position=position
        )
