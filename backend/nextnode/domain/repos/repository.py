"""A project's GitHub repository (#199; Team Lead decisions of 28 Nov 2026).

The repository lives in the **client's** GitHub account: the client installs
the NextNode GitHub App there, and the app acts only on the repositories they
allow. NextNode never stores the code. GitHub can't let an app create a
repository in a personal account, so there the client creates it and the
repository admin connects it; in an organisation NextNode creates it from the
NextNode template.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime

from nextnode.domain.errors import ValidationError

REPO_NAME_MAX = 100
_NAME = re.compile(r"^[A-Za-z0-9._-]+$")


def clean_repo_name(name: str) -> str:
    """GitHub's rules: letters, digits, '.', '-' and '_'; spaces become '-'."""
    value = "-".join(name.strip().split())
    if not value or len(value) > REPO_NAME_MAX or not _NAME.match(value) or value in (".", ".."):
        message = "Use letters, numbers, dots, dashes or underscores, such as booking-app."
        raise ValidationError(message, {"name": [message]})
    return value


@dataclass(frozen=True)
class Installation:
    """The NextNode GitHub App installed on a client's GitHub account."""

    installation_id: int
    account_login: str
    account_type: str  # Organization | User
    client_account_id: int
    installed_at: datetime
    removed_at: datetime | None = None

    @property
    def is_organization(self) -> bool:
        return self.account_type == "Organization"

    @property
    def active(self) -> bool:
        return self.removed_at is None


@dataclass(frozen=True)
class LinkedRepository:
    project_id: int
    installation_id: int
    full_name: str  # owner/name
    html_url: str
    default_branch: str
    repo_admin_account_id: int  # the Team Lead by default, or a member the Lead named
    created_by_nextnode: bool  # from the template (organisations), or connected (personal accounts)
    linked_at: datetime
    disconnected_at: datetime | None = None  # the client removed the app or the repository
    transfer_to: str | None = None  # a handover transfer waiting for GitHub's confirmation

    @property
    def owner(self) -> str:
        return self.full_name.split("/", 1)[0]


@dataclass(frozen=True)
class RepoEvent:
    """What GitHub reported, shown on the project page: CI, merged pull requests, previews."""

    project_id: int
    kind: str  # ci | pr_merged | preview | push | access_changed_on_github | transferred
    title: str
    url: str
    status: str  # success | failure | pending | info
    at: datetime
    id: int | None = None
