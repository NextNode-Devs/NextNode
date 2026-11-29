"""The container's Lead and member replacement wiring (A10, #184). Kept out
of ``container.py`` for its 500-line limit; ``Container`` inherits it, so tests
still swap these stores with ``override_container()``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from django.conf import settings

from nextnode.application.teams.replacement import ReplacementCommands, ReplacementDeps
from nextnode.application.teams.replacement_ports import (
    MembershipStore,
    ProposalStore,
    SignatureStore,
    WorkspaceRoster,
)
from nextnode.application.teams.replacement_views import ReplacementViews
from nextnode.infrastructure.persistence.replacement import (
    DjangoMembershipStore,
    DjangoProposalStore,
    DjangoSignatureStore,
)


def _roster() -> WorkspaceRoster:
    from nextnode.infrastructure.repo_wiring import RepoAwareRoster  # #199

    return RepoAwareRoster()


@dataclass(frozen=True, kw_only=True)
class ReplacementWiring:
    memberships: MembershipStore = field(default_factory=DjangoMembershipStore)
    lead_proposals: ProposalStore = field(default_factory=DjangoProposalStore)
    offer_signatures: SignatureStore = field(default_factory=DjangoSignatureStore)
    workspace_roster: WorkspaceRoster = field(default_factory=_roster)  # also keeps GitHub access in step

    @property
    def _replacement(self) -> ReplacementDeps:
        c: Any = self  # the Container, which holds the shared adapters below
        return ReplacementDeps(
            projects=c.projects,
            memberships=self.memberships,
            proposals=self.lead_proposals,
            signatures=self.offer_signatures,
            roster=self.workspace_roster,
            offers=c.offers,
            activity=c.lead_activity,
            names=c.account_names,
            notifications=c.notifications,
            clock=c.clock,
            uow=c.uow,
        )

    @property
    def replacement(self) -> ReplacementCommands:
        return ReplacementCommands(self._replacement)

    @property
    def replacement_views(self) -> ReplacementViews:
        c: Any = self
        return ReplacementViews(self._replacement, c.team_candidacies, settings.ENV.deposit_percent)
