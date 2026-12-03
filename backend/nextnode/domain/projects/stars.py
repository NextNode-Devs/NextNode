"""Client stars (NN-44, #187): clients star developer projects to show demand.

Only a client stars, and only a developer-created project; one star per client
per project (the table's unique constraint), removable. Developers see the
count, never who starred."""

from __future__ import annotations

from nextnode.domain.accounts import Role
from nextnode.domain.errors import ForbiddenError
from nextnode.domain.projects.project import Project


def ensure_can_star(role: Role | None, project: Project) -> None:
    if role is not Role.CLIENT:
        raise ForbiddenError("Only clients can star projects.")
    if project.is_client_project:
        raise ForbiddenError("Only developer projects can be starred.")
