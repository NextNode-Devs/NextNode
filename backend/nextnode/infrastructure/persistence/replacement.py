"""Django adapters for A10's replacement ports (#184). ORM models never leave this module."""

from __future__ import annotations

from datetime import datetime

from django.db.models import Max

from nextnode.application.teams.replacement_ports import FormerSeat, LeadProposal, Seat
from nextnode.domain.errors import AccessReason
from nextnode.infrastructure.persistence.models import (
    ConversationModel,
    ConversationParticipantModel,
    DeveloperProfileModel,
    TeamMembershipModel,
)
from nextnode.infrastructure.persistence.replacement_models import LeadProposalModel, OfferCoSignatureModel

M = TeamMembershipModel
ENDED = (M.Status.LEFT, M.Status.REMOVED, M.Status.LEAD_REPLACED)
REASON = {
    "left": AccessReason.LEFT,
    "removed": AccessReason.REMOVED,
    "lead_replaced": AccessReason.LEAD_REPLACED,
}


class DjangoMembershipStore:
    def end(self, project_id: int, account_id: int, state: str, at: datetime, by: int | None) -> None:
        M.objects.filter(team__project_id=project_id, account_id=account_id, status=M.Status.APPROVED).update(
            status=state, ended_at=at, ended_by_id=by
        )

    def make_lead(self, project_id: int, account_id: int) -> None:
        M.objects.filter(team__project_id=project_id, account_id=account_id, status=M.Status.APPROVED).update(
            role=M.Role.LEAD
        )

    def seats(self, project_id: int) -> list[Seat]:
        rows = list(
            M.objects.filter(
                team__project_id=project_id, status__in=[M.Status.APPROVED, *ENDED]
            ).select_related("account", "ended_by")
        )
        skills = {
            p.account_id: tuple(s.label for s in p.skills.all())
            for p in DeveloperProfileModel.objects.filter(
                account_id__in=[r.account_id for r in rows]
            ).prefetch_related("skills")
        }

        def order(row: M) -> tuple:
            if row.status == M.Status.APPROVED:
                return (0, 0 if row.role == M.Role.LEAD else 1, row.created_at.timestamp(), row.id)
            return (1, -(row.ended_at.timestamp() if row.ended_at else 0), 0, row.id)

        return [
            Seat(
                account_id=r.account_id,
                display_name=r.account.display_name,
                role="lead" if r.role == M.Role.LEAD else "member",
                state="active" if r.status == M.Status.APPROVED else r.status,
                skills=skills.get(r.account_id, ()),
                joined_at=r.created_at,
                ended_at=r.ended_at,
                ended_by_name=r.ended_by.display_name if r.ended_by else None,
            )
            for r in sorted(rows, key=order)
        ]

    def former(self, account_id: int) -> list[FormerSeat]:
        current = set(
            M.objects.filter(account_id=account_id, status=M.Status.APPROVED).values_list(
                "team__project_id", flat=True
            )
        )
        rows = (
            M.objects.filter(account_id=account_id, status__in=ENDED, team__project__deleted_at__isnull=True)
            .exclude(team__project_id__in=current)
            .select_related("team__project", "ended_by")
            .order_by("-ended_at")
        )
        seen: set[int] = set()
        former = []
        for r in rows:
            project = r.team.project
            if project.id in seen:
                continue
            seen.add(project.id)
            former.append(
                FormerSeat(
                    project_id=project.id,
                    kind=project.kind,
                    status=project.status,
                    title=project.title,
                    role="lead" if r.role == M.Role.LEAD else "member",
                    reason=REASON[r.status],
                    ended_at=r.ended_at or r.created_at,
                    by_name=r.ended_by.display_name if r.ended_by else None,
                )
            )
        return former


def _to_proposal(row: LeadProposalModel) -> LeadProposal:
    return LeadProposal(
        project_id=row.project_id,
        candidate_account_id=row.candidate_id,
        proposed_by_account_id=row.proposed_by_id,
        outgoing_lead_account_id=row.outgoing_lead_id,
        proposed_at=row.proposed_at,
        status=row.status,
        decided_at=row.decided_at,
        id=row.id,
    )


class DjangoProposalStore:
    def add(self, proposal: LeadProposal) -> LeadProposal:
        row = LeadProposalModel.objects.create(
            project_id=proposal.project_id,
            candidate_id=proposal.candidate_account_id,
            proposed_by_id=proposal.proposed_by_account_id,
            outgoing_lead_id=proposal.outgoing_lead_account_id,
            proposed_at=proposal.proposed_at,
        )
        return _to_proposal(row)

    def save(self, proposal: LeadProposal) -> None:
        LeadProposalModel.objects.filter(pk=proposal.id).update(
            status=proposal.status, decided_at=proposal.decided_at
        )

    def get(self, proposal_id: int) -> LeadProposal | None:
        row = LeadProposalModel.objects.filter(pk=proposal_id).first()
        return _to_proposal(row) if row else None

    def latest(self, project_id: int) -> LeadProposal | None:
        row = LeadProposalModel.objects.filter(project_id=project_id).order_by("-proposed_at", "-id").first()
        return _to_proposal(row) if row else None


class DjangoSignatureStore:
    def signed_at(self, proposal_id: int) -> datetime | None:
        return (
            OfferCoSignatureModel.objects.filter(proposal_id=proposal_id)
            .values_list("signed_at", flat=True)
            .first()
        )

    def add(self, offer_id: int, lead_id: int, proposal_id: int, at: datetime) -> None:
        OfferCoSignatureModel.objects.create(
            offer_id=offer_id, lead_id=lead_id, proposal_id=proposal_id, signed_at=at
        )


class DjangoWorkspaceRoster:
    """Keeps the team's workspace chat in step with the team: whoever left is
    dropped (and can no longer open it); a replacement is added. Messages stay."""

    def sync(self, project_id: int, account_ids: list[int]) -> None:
        chat = ConversationModel.objects.filter(
            subject_kind="project_workspace", subject_id=str(project_id)
        ).first()
        if chat is None:
            return
        wanted = set(account_ids)
        ConversationParticipantModel.objects.filter(conversation=chat).exclude(account_id__in=wanted).delete()
        present = set(
            ConversationParticipantModel.objects.filter(conversation=chat).values_list(
                "account_id", flat=True
            )
        )
        position = (
            ConversationParticipantModel.objects.filter(conversation=chat).aggregate(p=Max("position"))["p"]
            or 0
        )
        for account_id in sorted(wanted - present):
            position += 1
            ConversationParticipantModel.objects.create(
                conversation=chat, account_id=account_id, position=position
            )
