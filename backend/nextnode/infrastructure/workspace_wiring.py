"""The container's workspace wiring (NN-53, #194): meetings, updates and the
confidential switch. Kept out of ``container.py`` for its 500-line limit;
``Container`` inherits it, so tests still swap the store with
``override_container(workspace_store=...)``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from nextnode.application.workspace.use_cases import Workspace, WorkspaceDeps, WorkspaceStore
from nextnode.infrastructure.persistence.workspace import DjangoWorkspaceStore


@dataclass(frozen=True, kw_only=True)
class WorkspaceWiring:
    workspace_store: WorkspaceStore = field(default_factory=DjangoWorkspaceStore)

    @property
    def workspace(self) -> Workspace:
        c: Any = self  # the Container, which holds the shared adapters below
        return Workspace(
            WorkspaceDeps(
                projects=c.projects,
                store=self.workspace_store,
                milestones=c.milestone_store,
                names=c.account_names,
                notifications=c.notifications,
                clock=c.clock,
                uow=c.uow,
            )
        )
