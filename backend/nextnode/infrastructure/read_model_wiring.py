"""The container's read-model wiring: the dashboard (A5, #179) and developer
matches (A6, #180). Kept out of ``container.py`` for its 500-line limit;
``Container`` inherits it. Both only read, through the adapters and use cases
the container already has, so tests that swap those with
``override_container()`` change these too."""

from __future__ import annotations

from typing import Any

from nextnode.application.accounts.matching import ListDeveloperMatches
from nextnode.application.dashboard.query import GetDashboard


class ReadModelWiring:
    @property
    def dashboard(self) -> GetDashboard:
        c: Any = self  # the Container, which holds the shared adapters below
        return GetDashboard(
            projects=c.projects,
            offers=c.offers,
            milestones=c.milestone_store,
            deposits=c.deposit_status,
            activity=c.activity_checks,
            team_candidacies=c.teams.list_my_candidacies.execute,
            lead_candidacies=c.list_my_lead_candidacies.execute,
            conversations=c.list_conversations.execute,
            former=c.memberships.former,  # A10
            latest_updates=c.workspace.latest_updates,  # NN-53
        )

    @property
    def developer_matches(self) -> ListDeveloperMatches:
        c: Any = self
        return ListDeveloperMatches(c.projects, c.developer_search, c.clock)
