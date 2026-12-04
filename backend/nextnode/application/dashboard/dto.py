"""What ``GET /api/dashboard/`` returns (A5, #179). The shapes are the
frontend's ``DashboardProject``, ``AttentionItem`` and ``InboxItem``
(``entities/project/model/dashboard.ts``, ``entities/conversation/model/inbox.ts``),
plus ``progress`` for the client's progress bar (NN-49) and a ``link`` on each
attention item."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ProjectBrief:
    id: int
    kind: str
    status: str
    title: str


@dataclass(frozen=True)
class NextMilestone:
    sequence: int
    title: str
    due_date: str
    status: str


@dataclass(frozen=True)
class ProgressView:
    """A client project with an accepted milestone plan: how far along it is,
    what's due next and how much has been paid (stakeholder Meeting 2, Q3)."""

    milestones_done: int
    milestones_total: int
    next_milestone: NextMilestone | None  # None once every milestone is approved
    paid_cents: int  # the deposit and the final payment, once Stripe confirms each; refunds taken off
    total_cents: int  # the accepted offer's total


@dataclass(frozen=True)
class DashboardProjectView:
    project: ProjectBrief
    role: str  # lead | assistant_lead | member | client
    has_access: bool  # False once they've left (A10); then only the brief is sent
    progress: ProgressView | None
    latest_update: dict | None  # the frontend's ProjectUpdate (NN-53, #194); null with none
    needs_lead: bool = False  # a posted client project with no Team Lead yet (NN-49)


@dataclass(frozen=True)
class AttentionView:
    id: str
    kind: str  # review_milestone | review_offer | applicants_waiting | invitation_waiting | activity_check
    project_id: int
    project_title: str
    role: str | None
    text: str
    action_label: str
    link: str


@dataclass(frozen=True)
class InboxItemView:
    id: str
    tab: str  # team | messages | applications
    title: str
    subtitle: str
    preview: str
    unread_count: int
    updated_at: str


@dataclass(frozen=True)
class DashboardView:
    projects: list[DashboardProjectView]
    attention: list[AttentionView]
    conversations: list[InboxItemView]  # newest activity first
