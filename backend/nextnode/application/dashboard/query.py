"""The unified dashboard read model (A5, #179; NN-32 #88).

One request gives the dashboard everything: each of the viewer's projects
with their role on it (the Assistant Lead included), a progress bar for
client projects with a plan, what needs the viewer's attention, and their
conversations with unread counts in the three inbox tabs. It only reads: it
is built from the existing ports and use cases, so every rule stays where it
already lives.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Callable
from dataclasses import replace
from typing import Protocol

from nextnode.application.conversations.dto import ConversationView
from nextnode.application.dashboard.dto import (
    AttentionView,
    DashboardProjectView,
    DashboardView,
    InboxItemView,
    NextMilestone,
    ProgressView,
    ProjectBrief,
)
from nextnode.application.hiring.queries import MyLeadCandidacyView
from nextnode.application.milestones.ports import MilestoneStore
from nextnode.application.payments.ports import PaymentRepository
from nextnode.application.ports import Actor
from nextnode.application.projects.dto import needs_lead
from nextnode.application.projects.ports import ProjectRecord, ProjectRepository
from nextnode.application.start_gate.ports import OfferRepository
from nextnode.application.teams.queries import MyCandidacyView
from nextnode.application.teams.replacement_ports import FormerSeat
from nextnode.domain.accounts import Role
from nextnode.domain.errors import ForbiddenError
from nextnode.domain.start_gate import MilestoneStatus, OfferStatus, accepted_offer, latest_offer

TABS = {
    "project_workspace": "team",
    "lead_application": "messages",
    "lead_invitation": "messages",
    "team_candidacy": "applications",
    "project_interest": "messages",  # NN-43: a client and a developer about buying a project
}


class ActivityCheckReader(Protocol):
    def latest_for(self, project_id: int): ...


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


class GetDashboard:
    def __init__(
        self,
        projects: ProjectRepository,
        offers: OfferRepository,
        milestones: MilestoneStore,
        payments: PaymentRepository,
        activity: ActivityCheckReader,
        team_candidacies: Callable[[Actor], list[MyCandidacyView]],
        lead_candidacies: Callable[[Actor], list[MyLeadCandidacyView]],
        conversations: Callable[[Actor], list[ConversationView]],
        former: Callable[[int], list[FormerSeat]] | None = None,
        latest_updates: Callable[[list[int]], dict[int, dict]] | None = None,
    ) -> None:
        self._projects = projects
        self._offers = offers
        self._milestones = milestones
        self._payments = payments
        self._activity = activity
        self._team_candidacies = team_candidacies
        self._lead_candidacies = lead_candidacies
        self._conversations = conversations
        self._former = former
        self._latest_updates = latest_updates

    def execute(self, actor: Actor) -> DashboardView:
        me = actor.account_id
        if me is None:
            raise ForbiddenError("Finish setting up your account first.")
        records = self._projects.owned_by(me) if actor.role is Role.CLIENT else self._projects.with_member(me)
        ids = [r.project.id for r in records if r.project.id is not None]
        latest = self._latest_updates(ids) if self._latest_updates else {}
        projects = [
            replace(self._project(record, me), latest_update=latest.get(record.project.id))
            for record in records
        ]
        for gone in self._former(me) if self._former else []:  # A10: listed, but nothing opens
            brief = ProjectBrief(gone.project_id, gone.kind, gone.status, gone.title)
            projects.append(DashboardProjectView(brief, gone.role, False, None, None))
        team = self._team_candidacies(actor)
        lead = self._lead_candidacies(actor)
        attention = [item for record in records for item in self._project_attention(record, me)]
        attention += self._candidacy_attention(team, lead, me, actor.role)
        return DashboardView(projects, attention, self._inbox(actor, records, team, lead))

    # --- projects -----------------------------------------------------------------------

    @staticmethod
    def _role(record: ProjectRecord, me: int) -> str:
        team = record.team
        if team.is_lead(me):
            return "lead"
        if team.is_assistant_lead(me):
            return "assistant_lead"
        if team.is_member(me):
            return "member"
        return "client"

    def _project(self, record: ProjectRecord, me: int) -> DashboardProjectView:
        p = record.project
        assert p.id is not None
        brief = ProjectBrief(p.id, p.kind.value, p.status.value, p.details.title)
        return DashboardProjectView(
            brief, self._role(record, me), True, self._progress(record), None, needs_lead(record)
        )

    def _progress(self, record: ProjectRecord) -> ProgressView | None:
        p = record.project
        if not p.is_client_project or p.id is None:
            return None
        offer = accepted_offer(self._offers.for_project(p.id))
        plan = self._milestones.accepted_plan(p.id) if offer and offer.plan else []
        if offer is None or not plan:
            return None
        done = sum(1 for m in plan if m.status is MilestoneStatus.COMPLETED)
        upcoming = next((m for m in plan if m.status is not MilestoneStatus.COMPLETED), None)
        paid = sum(x.amount_cents for x in self._payments.for_project(p.id) if x.counts_as_paid)
        return ProgressView(
            milestones_done=done,
            milestones_total=len(plan),
            next_milestone=NextMilestone(
                upcoming.sequence, upcoming.title, upcoming.due_date.isoformat(), upcoming.status.value
            )
            if upcoming
            else None,
            paid_cents=paid,
            total_cents=offer.terms.total_cents,
        )

    # --- attention ------------------------------------------------------------------------

    def _project_attention(self, record: ProjectRecord, me: int) -> list[AttentionView]:
        p = record.project
        assert p.id is not None
        title, role = p.details.title, self._role(record, me)
        items: list[AttentionView] = []
        if role == "client" and p.is_client_project:
            latest = latest_offer(self._offers.for_project(p.id))
            if latest is not None and latest.status is OfferStatus.SENT:
                items.append(
                    AttentionView(
                        f"offer-{latest.id}",
                        "review_offer",
                        p.id,
                        title,
                        role,
                        f"Version {latest.version} of the Team Lead's offer is waiting for your answer.",
                        "Review the offer",
                        f"/projects/{p.id}",
                    )
                )
            for m in self._milestones.accepted_plan(p.id):
                if m.status is MilestoneStatus.UNDER_REVIEW:
                    items.append(
                        AttentionView(
                            f"milestone-{m.id}",
                            "review_milestone",
                            p.id,
                            title,
                            role,
                            f"Milestone {m.sequence}, {m.title}, is ready for your check.",
                            "Check the milestone",
                            f"/projects/{p.id}/milestones",
                        )
                    )
        if role != "client" and not p.is_client_project:
            check = self._activity.latest_for(p.id)
            if check is not None and check.status.value == "pending":
                items.append(
                    AttentionView(
                        f"activity-{check.id}",
                        "activity_check",
                        p.id,
                        title,
                        role,
                        "Is this project still active? Confirm it, or it closes when time runs out.",
                        "Confirm it's active",
                        f"/projects/{p.id}",
                    )
                )
        return items

    @staticmethod
    def _candidacy_attention(
        team: list[MyCandidacyView], lead: list[MyLeadCandidacyView], me: int, role: Role | None
    ) -> list[AttentionView]:
        items: list[AttentionView] = []
        waiting = Counter(
            (c.project_id, c.project_title)
            for c in team
            if c.status == "pending" and c.kind == "application" and c.my_part == "lead"
        )
        for (project_id, title), n in waiting.items():
            text = f"{_plural(n, 'developer', 'developers')} asked to join your team."
            items.append(
                AttentionView(
                    f"applicants-{project_id}",
                    "applicants_waiting",
                    project_id,
                    title,
                    "lead",
                    text,
                    "Review applications",
                    f"/projects/{project_id}",
                )
            )
        for c in team:
            if c.status == "pending" and c.kind == "invitation" and c.my_part == "developer":
                items.append(
                    AttentionView(
                        f"team-invite-{c.candidacy_id}",
                        "invitation_waiting",
                        c.project_id,
                        c.project_title,
                        None,
                        f"{c.lead_name} invited you to join this team.",
                        "See the invitation",
                        f"/projects/{c.project_id}",
                    )
                )
        if role is Role.CLIENT:
            candidates = Counter((c.project_id, c.project_title) for c in lead if c.status == "candidate")
            for (project_id, title), n in candidates.items():
                text = f"{_plural(n, 'developer wants', 'developers want')} to lead this project."
                items.append(
                    AttentionView(
                        f"lead-candidates-{project_id}",
                        "applicants_waiting",
                        project_id,
                        title,
                        "client",
                        text,
                        "Review applicants",
                        f"/projects/{project_id}",
                    )
                )
        else:
            for c in lead:
                if c.status == "invited":
                    items.append(
                        AttentionView(
                            f"lead-invite-{c.candidacy_id}",
                            "invitation_waiting",
                            c.project_id,
                            c.project_title,
                            None,
                            f"{c.client_name} invited you to lead this project.",
                            "See the invitation",
                            f"/projects/{c.project_id}",
                        )
                    )
        return items

    # --- inbox ------------------------------------------------------------------------------------

    def _inbox(
        self,
        actor: Actor,
        records: list[ProjectRecord],
        team: list[MyCandidacyView],
        lead: list[MyLeadCandidacyView],
    ) -> list[InboxItemView]:
        titles = {str(r.project.id): r.project.details.title for r in records}
        by_conversation = {c.conversation_id: c.project_title for c in [*team, *lead] if c.conversation_id}
        items = []
        for conv in self._conversations(actor):
            tab = TABS.get(conv.subject_kind)
            if tab is None:
                continue
            others = [p.display_name for p in conv.participants if p.account_id != actor.account_id]
            if tab == "team":
                title, subtitle = titles.get(conv.subject_id, "Project"), "Team chat"
            else:
                fallback = (
                    "About buying a project" if conv.subject_kind == "project_interest" else "Conversation"
                )
                title = by_conversation.get(conv.id, fallback)
                subtitle = f"With {', '.join(others)}" if others else ""
            last = conv.last_message
            items.append(
                InboxItemView(
                    id=conv.id,
                    tab=tab,
                    title=title,
                    subtitle=subtitle,
                    preview=last.body[:140] if last else "",
                    unread_count=conv.unread_count,
                    updated_at=(last.created_at if last and last.created_at else conv.created_at) or "",
                )
            )
        return sorted(items, key=lambda item: item.updated_at, reverse=True)
