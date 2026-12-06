"""Django adapter for Q4's ``PortfolioShareLinkRepository``. ORM models never leave this module."""

from __future__ import annotations

from nextnode.domain.accounts.portfolio_share import PortfolioShareLink
from nextnode.infrastructure.persistence.portfolio_share_models import PortfolioShareLinkModel


def _to_link(row: PortfolioShareLinkModel) -> PortfolioShareLink:
    return PortfolioShareLink(
        account_id=row.account_id,
        token=row.token,
        created_at=row.created_at,
        revoked_at=row.revoked_at,
        id=row.id,
    )


class DjangoPortfolioShareLinkRepository:
    def add(self, link: PortfolioShareLink) -> PortfolioShareLink:
        row = PortfolioShareLinkModel.objects.create(
            account_id=link.account_id, token=link.token, created_at=link.created_at
        )
        return _to_link(row)

    def save(self, link: PortfolioShareLink) -> None:
        PortfolioShareLinkModel.objects.filter(pk=link.id).update(revoked_at=link.revoked_at)

    def live_for_account(self, account_id: int) -> list[PortfolioShareLink]:
        rows = PortfolioShareLinkModel.objects.select_for_update().filter(
            account_id=account_id, revoked_at__isnull=True
        )
        return [_to_link(row) for row in rows]

    def live_by_token(self, token: str) -> PortfolioShareLink | None:
        row = PortfolioShareLinkModel.objects.filter(token=token, revoked_at__isnull=True).first()
        return _to_link(row) if row else None
