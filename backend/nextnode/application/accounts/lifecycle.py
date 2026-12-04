"""Deactivate, activate and delete an account (NN-48, #191; Phase 3 decisions,
3 Dec 2026, recorded in docs/decisions/phase-2-product-decisions.md).

- **Deactivate**: the account becomes ``inactive``. The person is signed out,
  hidden from the directory, feed and suggestions, can't be invited or written
  to, and keeps everything. Signing in again offers to activate it.
- **Delete**: the profile, portfolio, skills, certificates and notifications
  are removed and the Clerk sign-in is deleted. Messages, payments, offers and
  signatures stay, shown as "NextNode User". Their team seats end (a spot
  opens) and everything still pending on them closes.
- Both are refused while the person is on an unfinished client project.
- A Team Lead of a developer project who deactivates or deletes starts NN-39's
  "Is this project still active?" check straight away (NN-39 unchanged).
"""

from __future__ import annotations

from dataclasses import dataclass

from nextnode.application.accounts.certificates import CertificateRepository
from nextnode.application.accounts.lifecycle_ports import (
    AccountLifecycleStore,
    AccountTies,
    IdentityProvider,
    PendingItems,
    ProjectRef,
)
from nextnode.application.accounts.ports import AccountRepository
from nextnode.application.conversations.ports import Clock, ConversationEvents
from nextnode.application.ports import Actor, Notification, NotificationCategory, NotificationSender
from nextnode.application.projects.ports import FileStorage, ProjectRepository, UnitOfWork
from nextnode.application.stewardship.dto import team_updated_frame
from nextnode.application.stewardship.ports import ActivityChecks
from nextnode.application.teams.replacement_ports import MembershipStore
from nextnode.domain.accounts import Account, AccountStatus
from nextnode.domain.accounts.status import activated, deactivated, deleted
from nextnode.domain.errors import ConflictError, NotFoundError
from nextnode.domain.projects.activity_check import ActivityCheck

NO_ACCOUNT = "Finish setting up your account first."
CLOSED_REASON = "The other person deleted their account."


@dataclass(frozen=True)
class ProjectRefView:
    project_id: int
    title: str
    role: str

    @classmethod
    def of(cls, ref: ProjectRef) -> ProjectRefView:
        return cls(ref.project_id, ref.title, ref.role)


@dataclass(frozen=True)
class AccountLifecycleView:
    """``GET /api/me/account/``: what the first confirmation pop-up explains."""

    status: str
    role: str  # developer | client: the pop-up words what is removed
    can_deactivate: bool
    can_delete: bool
    blocked_by: list[ProjectRefView]  # unfinished client projects
    led_developer_projects: list[ProjectRefView]  # an activity check starts on each
    teams: list[ProjectRefView]  # seats that end when the account is deleted
    certificate_count: int


@dataclass(frozen=True)
class AccountLifecycleDeps:
    accounts: AccountRepository
    store: AccountLifecycleStore
    ties: AccountTies
    pending: PendingItems
    identity: IdentityProvider
    memberships: MembershipStore
    projects: ProjectRepository
    checks: ActivityChecks
    certificates: CertificateRepository
    storage: FileStorage
    notifications: NotificationSender
    events: ConversationEvents
    clock: Clock
    uow: UnitOfWork


class AccountLifecycle:
    def __init__(self, deps: AccountLifecycleDeps) -> None:
        self._d = deps

    # --- shared ---------------------------------------------------------------------------

    def _account(self, actor: Actor) -> Account:
        account = self._d.accounts.get_by_clerk_id(actor.clerk_user_id)
        if account is None or account.id is None:
            raise NotFoundError(NO_ACCOUNT)
        return account

    def _refuse_if_blocked(self, account_id: int, doing: str) -> None:
        blocked = self._d.ties.unfinished_client_projects(account_id)
        if blocked:
            titles = ", ".join(f"“{ref.title}”" for ref in blocked)
            raise ConflictError(
                f"You can't {doing} your account while you're on a client project that isn't "
                f"finished: {titles}. Finish the project first."
            )

    def _ask_team(self, ref: ProjectRef, account_id: int, who: str) -> None:
        """NN-39's check, started now instead of after 30 quiet days."""
        d = self._d
        latest = d.checks.latest_for(ref.project_id)
        if latest is not None and latest.is_pending:
            return
        record = d.projects.get(ref.project_id)
        if record is None or not record.project.is_open:
            return
        d.checks.add(ActivityCheck.ask(ref.project_id, d.clock.now()))
        people = record.team.participant_ids
        d.events.publish(people, team_updated_frame(ref.project_id, "activity_check"))
        for person in (p for p in people if p != account_id):
            d.notifications.send(
                Notification(
                    person,
                    NotificationCategory.TEAM,
                    "activity_check",
                    f"Is {ref.title} still active?",
                    f"{who} Confirm the project is still "
                    "active within 7 days; the first member to confirm becomes Assistant Lead.",
                    f"/projects/{ref.project_id}",
                )
            )

    # --- use cases --------------------------------------------------------------------------

    def preview(self, actor: Actor) -> AccountLifecycleView:
        account = self._account(actor)
        assert account.id is not None
        d = self._d
        blocked = d.ties.unfinished_client_projects(account.id)
        active = account.status is AccountStatus.ACTIVE
        return AccountLifecycleView(
            status=account.status.value,
            role=account.role.value,
            can_deactivate=active and not blocked,
            can_delete=account.status is not AccountStatus.DELETED and not blocked,
            blocked_by=[ProjectRefView.of(ref) for ref in blocked],
            led_developer_projects=[ProjectRefView.of(r) for r in d.ties.led_developer_projects(account.id)],
            teams=[ProjectRefView.of(ref) for ref in d.ties.seats(account.id)],
            certificate_count=len(d.certificates.for_account(account.id)),
        )

    def deactivate(self, actor: Actor) -> AccountLifecycleView:
        account = self._account(actor)
        assert account.id is not None
        with self._d.uow.atomic():
            self._refuse_if_blocked(account.id, "deactivate")
            self._d.store.set_status(account.id, deactivated(account.status))
            for ref in self._d.ties.led_developer_projects(account.id):
                self._ask_team(
                    ref, account.id, f"{account.display_name}, the Team Lead, deactivated their account."
                )
        return self.preview(actor)

    def activate(self, actor: Actor) -> AccountLifecycleView:
        account = self._account(actor)
        assert account.id is not None
        with self._d.uow.atomic():
            self._d.store.set_status(account.id, activated(account.status))
        return self.preview(actor)

    def delete(self, actor: Actor) -> None:
        account = self._account(actor)
        assert account.id is not None
        d, me = self._d, account.id
        files = [c.storage_key for c in d.certificates.for_account(me)]
        with d.uow.atomic():
            deleted(account.status)
            self._refuse_if_blocked(me, "delete")
            now = d.clock.now()
            led = d.ties.led_developer_projects(me)
            d.pending.close_for(me, CLOSED_REASON, now)
            for seat in d.ties.seats(me):
                d.memberships.end(seat.project_id, me, "left", now, None)
            d.store.erase(me)
            for ref in led:
                self._ask_team(ref, me, "The Team Lead deleted their account.")
            # Last, so a refusal from Clerk rolls everything above back.
            d.identity.delete_user(account.clerk_user_id)
        for key in files:
            d.storage.delete(key)  # best effort, after the rows are gone
