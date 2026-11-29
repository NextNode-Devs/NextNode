"""Every GitHub use case (#199), built once from the shared collaborators."""

from __future__ import annotations

from nextnode.application.repos.commands import RepoCommands
from nextnode.application.repos.deps import RepoDeps, SyncAccess
from nextnode.application.repos.views import DailyCheck, RepoViews
from nextnode.application.repos.webhook import HandleGitHubWebhook


class RepoUseCases:
    def __init__(self, deps: RepoDeps) -> None:
        self.commands = RepoCommands(deps)
        self.views = RepoViews(deps)
        self.webhook = HandleGitHubWebhook(deps)
        self.daily_check = DailyCheck(deps)
        self.sync = SyncAccess(deps)
