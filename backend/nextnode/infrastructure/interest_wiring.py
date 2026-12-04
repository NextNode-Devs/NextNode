"""The container's interest and handover wiring (NN-43, #186). Kept out of
``container.py`` for its 500-line limit; ``Container`` inherits it, so tests can
swap a store with ``override_container(interest_requests=...)``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from nextnode.application.interest.ports import (
    ConversationMembers,
    HandoverStore,
    InterestStore,
    ProjectOwnership,
)
from nextnode.application.interest.use_cases import Interest, InterestDeps
from nextnode.infrastructure.persistence.interest import (
    DjangoConversationMembers,
    DjangoHandoverStore,
    DjangoInterestStore,
    DjangoProjectOwnership,
)


@dataclass(frozen=True, kw_only=True)
class InterestWiring:
    interest_requests: InterestStore = field(default_factory=DjangoInterestStore)
    handovers: HandoverStore = field(default_factory=DjangoHandoverStore)
    project_ownership: ProjectOwnership = field(default_factory=DjangoProjectOwnership)
    conversation_members: ConversationMembers = field(default_factory=DjangoConversationMembers)

    @property
    def interest(self) -> Interest:
        c: Any = self  # the Container, which holds the shared adapters below
        return Interest(
            InterestDeps(
                projects=c.projects,
                requests=self.interest_requests,
                handovers=self.handovers,
                ownership=self.project_ownership,
                members=self.conversation_members,
                conversations=c.conversations,
                open_conversation=c.open_conversation,
                events=c.conversation_events,
                names=c.account_names,
                notifications=c.notifications,
                clock=c.clock,
                uow=c.uow,
                statuses=c.account_statuses,
            )
        )
