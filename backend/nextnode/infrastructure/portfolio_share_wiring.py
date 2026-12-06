"""The container's portfolio share-link wiring (Q4). Kept out of ``container.py``
for its 500-line limit; ``Container`` inherits it, so tests still swap the
store with ``override_container(portfolio_share_store=...)``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from nextnode.application.accounts.portfolio_sharing import PortfolioShareLinkRepository, PortfolioSharing
from nextnode.infrastructure.persistence.portfolio_shares import DjangoPortfolioShareLinkRepository


@dataclass(frozen=True, kw_only=True)
class PortfolioShareWiring:
    portfolio_share_store: PortfolioShareLinkRepository = field(
        default_factory=DjangoPortfolioShareLinkRepository
    )

    @property
    def portfolio_sharing(self) -> PortfolioSharing:
        c: Any = self  # the Container, which holds the shared adapters below
        return PortfolioSharing(
            c.portfolios,
            self.portfolio_share_store,
            c.access_policy,
            c.uow,
            c.clock,
            c.account_statuses,
        )
