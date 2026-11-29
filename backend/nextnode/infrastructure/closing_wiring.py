"""The container's wiring for finishing a client project (A7, #181). Kept out
of ``container.py`` for its 500-line limit; ``Container`` inherits it, so tests
still swap the store with ``override_container(closing_store=...)``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from django.conf import settings

from nextnode.application.closing.ports import ClosingStore
from nextnode.application.closing.use_cases import ClosingDeps, ProjectClosing
from nextnode.application.conversations.workspace import TeamWorkspaceChats
from nextnode.infrastructure.persistence.closing import DjangoClosingStore
from nextnode.infrastructure.repo_wiring import schedule_repo_sync


@dataclass(frozen=True, kw_only=True)
class ClosingWiring:
    closing_store: ClosingStore = field(default_factory=DjangoClosingStore)

    @property
    def project_closing(self) -> ProjectClosing:
        c: Any = self  # the Container, which holds the shared adapters below
        return ProjectClosing(
            ClosingDeps(
                projects=c.projects,
                offers=c.offers,
                milestones=c.milestone_store,
                store=self.closing_store,
                workspace=TeamWorkspaceChats(c.open_conversation, c.conversations),
                close_conversation=c.close_conversation.execute,
                notifications=c.notifications,
                clock=c.clock,
                uow=c.uow,
                on_team_change=schedule_repo_sync,
                deposit_percent=settings.ENV.deposit_percent,
            )
        )
