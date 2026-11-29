"""The container's wiring for payments after the deposit (A11, #185): the
payments page, the final payment and cancel-and-refund. Kept out of
``container.py`` for its 500-line limit; ``Container`` inherits it."""

from __future__ import annotations

from typing import Any

from django.conf import settings

from nextnode.application.conversations.workspace import TeamWorkspaceChats
from nextnode.application.payments.lifecycle import Payments, PaymentsDeps
from nextnode.infrastructure.repo_wiring import schedule_repo_sync


class PaymentsWiring:
    @property
    def payment_lifecycle(self) -> Payments:
        c: Any = self  # the Container, which holds the shared adapters below
        return Payments(
            PaymentsDeps(
                projects=c.projects,
                offers=c.offers,
                milestones=c.milestone_store,
                closing=c.closing_store,
                payments=c.payments,
                gateway=c.payment_gateway,
                workspace=TeamWorkspaceChats(c.open_conversation, c.conversations),
                close_conversation=c.close_conversation.execute,
                notifications=c.notifications,
                clock=c.clock,
                uow=c.uow,
                frontend_origin=settings.ENV.frontend_origins[0],
                on_team_change=schedule_repo_sync,
            )
        )
