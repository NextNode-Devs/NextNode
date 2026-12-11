"""Django adapters for deactivating, activating and deleting accounts (NN-48, #191)."""

from __future__ import annotations

from datetime import datetime

from django.db.models import Exists, OuterRef, Q

from nextnode.application.accounts.lifecycle_ports import ProjectRef
from nextnode.domain.accounts import DELETED_ACCOUNT_NAME, AccountStatus
from nextnode.infrastructure.persistence.certificate_models import CertificateModel
from nextnode.infrastructure.persistence.closing_models import ShippedProjectModel
from nextnode.infrastructure.persistence.interest_models import HandoverModel, InterestRequestModel
from nextnode.infrastructure.persistence.models import (
    AccountModel,
    ClientProfileModel,
    ConversationModel,
    DeveloperProfileModel,
    LeadCandidacyModel,
    PortfolioProjectModel,
    ProjectModel,
    TeamCandidacyModel,
    TeamMembershipModel,
)
from nextnode.infrastructure.persistence.notification_models import (
    NotificationModel,
    NotificationSettingModel,
)
from nextnode.infrastructure.persistence.portfolio_experience_models import PortfolioExperienceModel
from nextnode.infrastructure.persistence.portfolio_share_models import PortfolioShareLinkModel

M = TeamMembershipModel
FINISHED = (ProjectModel.Status.COMPLETED, ProjectModel.Status.ARCHIVED, ProjectModel.Status.CLOSED)


class DjangoAccountStatuses:
    def statuses(self, account_ids: list[int]) -> dict[int, AccountStatus]:
        rows = AccountModel.objects.filter(pk__in=account_ids).values_list("id", "status")
        return {account_id: AccountStatus(status) for account_id, status in rows}


class DjangoAccountLifecycleStore:
    def set_status(self, account_id: int, status: AccountStatus) -> None:
        AccountModel.objects.filter(pk=account_id).update(status=status.value)

    def erase(self, account_id: int) -> None:
        developer = DeveloperProfileModel.objects.filter(account_id=account_id).first()
        if developer is not None:
            PortfolioProjectModel.objects.filter(developer=developer).delete()
            PortfolioExperienceModel.objects.filter(developer=developer).delete()
            developer.skills.clear()
            developer.headline = developer.bio = developer.github_username = developer.resume_url = ""
            developer.location = developer.linkedin_url = developer.website_url = ""
            developer.is_available = False
            developer.save()
        ClientProfileModel.objects.filter(account_id=account_id).update(company_name="", industry="")
        CertificateModel.objects.filter(developer_id=account_id).delete()
        ShippedProjectModel.objects.filter(account_id=account_id).delete()
        NotificationModel.objects.filter(recipient_id=account_id).delete()
        NotificationSettingModel.objects.filter(account_id=account_id).delete()
        PortfolioShareLinkModel.objects.filter(account_id=account_id).delete()  # Q4
        AccountModel.objects.filter(pk=account_id).update(
            display_name=DELETED_ACCOUNT_NAME, avatar_url="", status=AccountStatus.DELETED.value
        )


def _seat_role(row: M) -> str:
    return str(row.role)


class DjangoAccountTies:
    def unfinished_client_projects(self, account_id: int) -> list[ProjectRef]:
        has_lead = M.objects.filter(team__project=OuterRef("pk"), role=M.Role.LEAD, status=M.Status.APPROVED)
        seated = M.objects.filter(
            team__project=OuterRef("pk"), account_id=account_id, status=M.Status.APPROVED
        )
        rows = (
            ProjectModel.objects.filter(kind=ProjectModel.Kind.CLIENT, deleted_at__isnull=True)
            .exclude(status__in=FINISHED)
            .annotate(has_lead=Exists(has_lead), seated=Exists(seated))
            .filter(Q(owner_id=account_id, has_lead=True) | Q(seated=True))
            .order_by("id")
        )
        refs = []
        for row in rows:
            if row.owner_id == account_id:
                refs.append(ProjectRef(row.id, row.title, "client"))
                continue
            seat = M.objects.get(team__project=row, account_id=account_id, status=M.Status.APPROVED)
            refs.append(ProjectRef(row.id, row.title, _seat_role(seat)))
        return refs

    def led_developer_projects(self, account_id: int) -> list[ProjectRef]:
        rows = M.objects.filter(
            account_id=account_id,
            role=M.Role.LEAD,
            status=M.Status.APPROVED,
            team__project__kind=ProjectModel.Kind.DEVELOPER,
            team__project__deleted_at__isnull=True,
        ).exclude(team__project__status__in=FINISHED)
        return [
            ProjectRef(row.team.project_id, row.team.project.title, "lead")
            for row in rows.select_related("team__project").order_by("team__project_id")
        ]

    def seats(self, account_id: int) -> list[ProjectRef]:
        rows = M.objects.filter(
            account_id=account_id, status=M.Status.APPROVED, team__project__deleted_at__isnull=True
        )
        return [
            ProjectRef(row.team.project_id, row.team.project.title, _seat_role(row))
            for row in rows.select_related("team__project").order_by("team__project_id")
        ]


class DjangoPendingItems:
    def close_for(self, account_id: int, reason: str, at: datetime) -> None:
        mine = Q(developer_id=account_id)
        team = TeamCandidacyModel.objects.filter(mine | Q(lead_id=account_id), status="pending")
        lead = LeadCandidacyModel.objects.filter(
            mine | Q(client_id=account_id), status__in=["invited", "candidate"]
        )
        interest = InterestRequestModel.objects.filter(mine | Q(client_id=account_id), status="pending")
        subjects = [
            *(("team_candidacy", str(pk)) for pk in team.values_list("pk", flat=True)),
            *((f"lead_{kind}", str(pk)) for pk, kind in lead.values_list("pk", "kind")),
            *(("project_interest", str(pk)) for pk in interest.values_list("pk", flat=True)),
        ]
        team.update(status="closed", closed_reason=reason[:200], decided_at=at)
        lead.update(status="closed", decided_at=at)
        interest.update(status="declined", decided_at=at)
        HandoverModel.objects.filter(lead_id=account_id, status="offered").update(
            status="withdrawn", decided_at=at
        )
        HandoverModel.objects.filter(client_id=account_id, status="offered").update(
            status="declined", decided_at=at
        )
        if not subjects:
            return
        match = Q()
        for kind, subject_id in subjects:
            match |= Q(subject_kind=kind, subject_id=subject_id)
        ConversationModel.objects.filter(match, status="open").update(
            status="closed", close_reason=reason[:200], closed_at=at
        )
