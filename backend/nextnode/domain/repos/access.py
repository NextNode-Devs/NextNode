"""Who gets which access to a project's repository (#199).

Access is kept in step with the team, and worked out here, never by hand:

- the **client** owns the repository (their account), so NextNode never changes them;
- the **repository admin** (the Team Lead, or a member they named) gets ``maintain``;
- the **other members** get ``push``;
- a **Jobs developer** gets ``push`` for their job only, until it is approved or
  expires (GitHub has no per-branch permission, so ``main`` is protected and
  workflow files need the admin's review instead);
- an **archived** project keeps its team on ``pull`` (read only); a **closed**
  (cancelled) project, and anyone who left, was removed, is deactivated or deleted,
  has no access at all;
- nobody gets access before accepting the current **NDA** version, and only
  with a GitHub username on their profile.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

NDA_VERSION = "draft-1"  # the wording is "To be defined" until it is researched


class RepoRole(StrEnum):
    PULL = "pull"
    PUSH = "push"
    MAINTAIN = "maintain"


@dataclass(frozen=True)
class JobGrant:
    project_id: int
    account_id: int
    job_ref: str  # the job it is for (Jobs, #195)
    branch: str  # where they work; main is protected
    expires_at: datetime
    revoked_at: datetime | None = None
    id: int | None = None

    def live(self, now: datetime) -> bool:
        return self.revoked_at is None and now < self.expires_at


@dataclass(frozen=True)
class AccessChange:
    login: str
    role: RepoRole | None  # None removes them
    was: RepoRole | None


def desired_access(
    *,
    repo_admin_id: int | None,  # None while the team has no Lead (someone left)
    member_ids: list[int],
    project_state: str,  # active | archived | closed
    logins: dict[int, str],  # account id -> GitHub username (only those with one)
    nda_accepted: set[int],
    allowed: set[int],  # accounts that are active (not deactivated or deleted)
    job_grants: list[JobGrant],
    now: datetime,
) -> dict[str, RepoRole]:
    if project_state == "closed":
        return {}
    wanted: dict[int, RepoRole] = {member: RepoRole.PUSH for member in member_ids}
    if repo_admin_id is not None:
        wanted[repo_admin_id] = RepoRole.MAINTAIN
    for grant in job_grants:
        if grant.live(now):
            wanted.setdefault(grant.account_id, RepoRole.PUSH)
    if project_state == "archived":
        wanted = {person: RepoRole.PULL for person in wanted}
    return {
        logins[person]: role
        for person, role in wanted.items()
        if person in logins and person in nda_accepted and person in allowed
    }


def plan_changes(desired: dict[str, RepoRole], current: dict[str, RepoRole]) -> list[AccessChange]:
    """The changes that bring GitHub in line: adds and role changes, then removals."""
    key = {login.casefold(): login for login in current}
    have = {login.casefold(): role for login, role in current.items()}
    changes = [
        AccessChange(login, role, have.get(login.casefold()))
        for login, role in sorted(desired.items())
        if have.get(login.casefold()) is not role
    ]
    wanted = {login.casefold() for login in desired}
    changes += [AccessChange(key[k], None, have[k]) for k in sorted(have) if k not in wanted]
    return changes
