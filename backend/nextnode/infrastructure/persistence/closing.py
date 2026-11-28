"""Django adapter for A7's ``ClosingStore`` (#181). ORM models never leave this module."""

from __future__ import annotations

from datetime import datetime

from nextnode.application.closing.ports import FinalApproval, ShippedRecord
from nextnode.domain.accounts import SkillName
from nextnode.infrastructure.persistence.closing_models import FinalApprovalModel, ShippedProjectModel


class DjangoClosingStore:
    def final_approval(self, project_id: int) -> FinalApproval | None:
        row = FinalApprovalModel.objects.filter(project_id=project_id).first()
        if row is None:
            return None
        return FinalApproval(row.project_id, row.approved_by_id, row.approved_at, row.final_payment_cents)

    def add_final_approval(self, approval: FinalApproval) -> None:
        FinalApprovalModel.objects.create(
            project_id=approval.project_id,
            approved_by_id=approval.approved_by_account_id,
            approved_at=approval.approved_at,
            final_payment_cents=approval.final_payment_cents,
        )

    def add_shipped(self, project_id: int, roles: dict[int, str], at: datetime) -> None:
        ShippedProjectModel.objects.bulk_create(
            ShippedProjectModel(project_id=project_id, account_id=account, role=role, shipped_at=at)
            for account, role in roles.items()
        )

    def shipped_for(self, account_id: int) -> list[ShippedRecord]:
        rows = (
            ShippedProjectModel.objects.filter(account_id=account_id, project__deleted_at__isnull=True)
            .select_related("project")
            .prefetch_related("project__tech_stack")
            .order_by("-shipped_at", "-id")
        )
        return [
            ShippedRecord(
                project_id=row.project_id,
                title=row.project.title,
                summary=row.project.description[:280],
                role=row.role,
                tech_stack=tuple(
                    SkillName(s.key, s.label)
                    for s in sorted(row.project.tech_stack.all(), key=lambda s: s.key)
                ),
                shipped_at=row.shipped_at,
                confidential=row.project.confidential,
            )
            for row in rows
        ]
