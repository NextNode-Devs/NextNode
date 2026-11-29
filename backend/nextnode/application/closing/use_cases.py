"""Finishing a client project (A7, #181; NN-17 #97).

    In progress ──(every milestone approved, A2)──▶ Completed
    Completed ──(the client's final approval)──▶ Archived

Final approval does everything in one step: the project and the team are
archived, the team's workspace chat becomes read-only, and every member gets
a "Shipped projects" entry on their portfolio. A confidential project is never
shown on anyone's portfolio. The final payment (the total minus the deposit)
is worked out and recorded, but charging it is the Team Lead's payments work
(A11, #185): until then it is shown "Planned" and nothing is charged.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from uuid import UUID

from nextnode.application.accounts.dto import SkillView
from nextnode.application.closing.ports import ClosingStore, FinalApproval
from nextnode.application.conversations.ports import Clock
from nextnode.application.milestones.ports import MilestoneStore
from nextnode.application.milestones.use_cases import role_of
from nextnode.application.ports import Actor, Notification, NotificationCategory, NotificationSender
from nextnode.application.projects.ports import ProjectRecord, ProjectRepository, UnitOfWork
from nextnode.application.start_gate.ports import OfferRepository, WorkspaceChats
from nextnode.domain.errors import ConflictError, ForbiddenError, NotFoundError
from nextnode.domain.payments import CURRENCY, deposit_for
from nextnode.domain.projects import ProjectStatus
from nextnode.domain.start_gate import accepted_offer

ARCHIVED_CHAT = "The project is archived. This chat is kept, read-only."
PROJECT_NOT_FOUND = "We couldn't find that project."


@dataclass(frozen=True)
class ClosingMilestoneView:
    sequence: int
    title: str
    approved_at: str | None


@dataclass(frozen=True)
class ProjectClosingView:
    """The frontend's ``ProjectClosing``, plus ``stage`` and ``can_give_final_approval``."""

    project_id: int
    milestones: list[ClosingMilestoneView]
    currency: str
    total_cents: int
    deposit_cents: int
    final_payment_cents: int  # PLANNED: not charged until A11
    final_approved_at: str | None
    archived_at: str | None
    confidential: bool
    stage: str  # milestones_open | awaiting_final_approval | archived
    can_give_final_approval: bool


@dataclass(frozen=True)
class ShippedProjectView:
    project_id: int
    title: str
    summary: str
    role: str
    tech_stack: list[SkillView]
    shipped_at: str


@dataclass(frozen=True)
class ShippedProjectsView:
    results: list[ShippedProjectView]  # newest first, never a confidential project
    hidden_confidential_count: int | None  # only for the portfolio's owner


@dataclass(frozen=True)
class ClosingDeps:
    projects: ProjectRepository
    offers: OfferRepository
    milestones: MilestoneStore
    store: ClosingStore
    workspace: WorkspaceChats
    close_conversation: Callable[[UUID, str], bool]
    notifications: NotificationSender
    clock: Clock
    uow: UnitOfWork
    deposit_percent: int  # the default, for an offer without a milestone plan
    on_team_change: Callable[[int], None] | None = None  # #199: repository access follows the archive


class ProjectClosing:
    def __init__(self, deps: ClosingDeps) -> None:
        self._d = deps

    # --- reading --------------------------------------------------------------------------

    def _load(self, actor: Actor, project_id: int, *, lock: bool = False) -> tuple[ProjectRecord, str]:
        record = (self._d.projects.get_for_update if lock else self._d.projects.get)(project_id)
        role = role_of(record, actor) if record else None
        if record is None or role is None or not record.project.is_client_project:
            raise NotFoundError(PROJECT_NOT_FOUND)
        return record, role

    def _view(self, record: ProjectRecord, role: str) -> ProjectClosingView:
        p = record.project
        assert p.id is not None
        offer = accepted_offer(self._d.offers.for_project(p.id))
        total = offer.terms.total_cents if offer else 0
        percent = offer.plan.deposit_percent if offer and offer.plan else self._d.deposit_percent
        deposit = deposit_for(total, percent) if offer else 0
        approval = self._d.store.final_approval(p.id)
        plan = self._d.milestones.accepted_plan(p.id)
        approved_at = approval.approved_at.isoformat() if approval else None
        if approval is not None:
            stage = "archived"
        elif p.status is ProjectStatus.COMPLETED:
            stage = "awaiting_final_approval"
        else:
            stage = "milestones_open"
        return ProjectClosingView(
            project_id=p.id,
            milestones=[
                ClosingMilestoneView(
                    m.sequence, m.title, m.approved_at.isoformat() if m.approved_at else None
                )
                for m in plan
            ],
            currency=CURRENCY.upper(),
            total_cents=total,
            deposit_cents=deposit,
            final_payment_cents=approval.final_payment_cents if approval else total - deposit,
            final_approved_at=approved_at,
            archived_at=approved_at,  # archived in the same step
            confidential=p.confidential,
            stage=stage,
            can_give_final_approval=role == "client" and stage == "awaiting_final_approval",
        )

    def get(self, actor: Actor, project_id: int) -> ProjectClosingView:
        """The client, the Team Lead and members."""
        record, role = self._load(actor, project_id)
        return self._view(record, role)

    # --- final approval -------------------------------------------------------------------------

    def approve(self, actor: Actor, project_id: int) -> ProjectClosingView:
        d = self._d
        with d.uow.atomic():
            record, role = self._load(actor, project_id, lock=True)
            if role != "client":
                raise ForbiddenError("Only the client gives final approval.")
            if record.project.status is not ProjectStatus.COMPLETED:
                raise ConflictError("Approve every milestone first; then you can give final approval.")
            assert actor.account_id is not None
            view = self._view(record, role)
            now = d.clock.now()
            d.projects.save(record.project.archive())
            team = record.team.archive()
            d.projects.save_team(team)
            d.store.add_final_approval(
                FinalApproval(project_id, actor.account_id, now, view.final_payment_cents)
            )
            roles = {member: "member" for member in team.member_account_ids}
            if team.lead_account_id is not None:
                roles[team.lead_account_id] = "lead"
            d.store.add_shipped(project_id, roles, now)
            if d.on_team_change is not None:
                d.on_team_change(project_id)  # the team keeps read-only repository access
            chat = d.workspace.conversation_id_for(project_id)
            if chat is not None:
                d.close_conversation(UUID(chat), ARCHIVED_CHAT)
            title = record.project.details.title
            for person in roles:
                d.notifications.send(
                    Notification(
                        person,
                        NotificationCategory.PROJECTS,
                        "project_archived",
                        "The client gave final approval",
                        f"{title} is finished and archived."
                        + ("" if record.project.confidential else " It's now on your portfolio."),
                        f"/projects/{project_id}/archived",
                    )
                )
            stored = d.projects.get(project_id)
            assert stored is not None
            return self._view(stored, role)

    # --- portfolios ----------------------------------------------------------------------------

    def shipped(self, actor: Actor, developer_account_id: int) -> ShippedProjectsView:
        """Anyone signed in reads a developer's shipped projects; confidential ones never appear."""
        if actor.account_id is None:
            raise ForbiddenError("Finish setting up your account first.")
        records = self._d.store.shipped_for(developer_account_id)
        listed = [
            ShippedProjectView(
                r.project_id,
                r.title,
                r.summary,
                r.role,
                [SkillView.of(s) for s in r.tech_stack],
                r.shipped_at.isoformat(),
            )
            for r in records
            if not r.confidential
        ]
        hidden = (
            sum(1 for r in records if r.confidential) if actor.account_id == developer_account_id else None
        )
        return ShippedProjectsView(listed, hidden)
