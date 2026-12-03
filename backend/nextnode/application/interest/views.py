"""What the interest and handover endpoints return (NN-43, #186). The
frontend's ``InterestRequest``, ``Handover`` and ``InterestPanel`` types."""

from __future__ import annotations

from dataclasses import dataclass

from nextnode.domain.interest import Handover, HandoverStatus, InterestRequest, InterestStatus
from nextnode.domain.projects import Team

# Actions a viewer can take on a request; the screen shows a button for each.
ACCEPT = "accept"
DECLINE = "decline"
REQUEST_LEAD = "request_lead"
HAND_OVER = "hand_over"
ACCEPT_HANDOVER = "accept_handover"
DECLINE_HANDOVER = "decline_handover"
WITHDRAW_HANDOVER = "withdraw_handover"


@dataclass(frozen=True)
class PersonView:
    account_id: int
    name: str


@dataclass(frozen=True)
class HandoverView:
    id: int
    status: str  # offered | accepted | declined | withdrawn
    price_cents: int
    offered_at: str | None
    decided_at: str | None

    @classmethod
    def of(cls, handover: Handover) -> HandoverView:
        assert handover.id is not None
        return cls(
            handover.id,
            handover.status.value,
            handover.price_cents,
            handover.offered_at.isoformat() if handover.offered_at else None,
            handover.decided_at.isoformat() if handover.decided_at else None,
        )


@dataclass(frozen=True)
class InterestView:
    id: int
    project_id: int
    project_title: str
    client: PersonView
    developer: PersonView
    lead: PersonView | None
    message: str
    status: str  # pending | accepted | declined
    lead_in_conversation: bool
    conversation_id: str | None
    created_at: str | None
    handover: HandoverView | None
    actions: list[str]


@dataclass(frozen=True)
class InterestPanelView:
    """The "Interested" card on a developer project's page, for the viewer."""

    project_id: int
    viewer: str  # client | team | other
    can_send: bool
    reason: str | None  # why the viewer can't send, when they are a client
    team: list[PersonView]  # who a client can write to; the Team Lead first
    mine: InterestView | None  # a client's own live request
    incoming: list[InterestView]  # requests sent to this developer, newest first


def actions_for(
    request: InterestRequest, handover: Handover | None, team: Team, actor_id: int, project_open: bool
) -> list[str]:
    """The buttons this person sees. The server checks each again when used."""
    found: list[str] = []
    if actor_id == request.developer_account_id and request.status is InterestStatus.PENDING:
        found += [ACCEPT, DECLINE]
    if request.status is not InterestStatus.ACCEPTED:
        return found
    offered = handover is not None and handover.status is HandoverStatus.OFFERED
    if actor_id == request.developer_account_id and not request.lead_is_in(team):
        found.append(REQUEST_LEAD)
    if team.is_lead(actor_id) and request.lead_is_in(team) and project_open and not offered:
        found.append(HAND_OVER)
    if offered and actor_id == request.client_account_id:
        found += [ACCEPT_HANDOVER, DECLINE_HANDOVER]
    if offered and handover is not None and actor_id == handover.lead_account_id:
        found.append(WITHDRAW_HANDOVER)
    return found
