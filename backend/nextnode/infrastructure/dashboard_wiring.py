"""The container's dashboard wiring (A5, #179). Kept out of ``container.py``
for its 500-line limit; ``Container`` inherits it. It reads through the
adapters and use cases the container already has, so tests that swap those
with ``override_container()`` change the dashboard too."""

from __future__ import annotations

from typing import Any

from nextnode.application.dashboard.query import GetDashboard


class DashboardWiring:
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
        )
