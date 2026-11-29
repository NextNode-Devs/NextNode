"""Reading Lead and member replacement (A10, #184): the Team tab
(``TeamChangesSnapshot``), the new Lead's signing screen (``LeadResignSnapshot``)
and the answer someone who lost access gets (FORBIDDEN with a reason)."""

from __future__ import annotations

from dataclasses import asdict, dataclass

from nextnode.application.ports import Actor
from nextnode.application.projects.ports import ProjectRecord
from nextnode.application.start_gate.dto import OfferView
from nextnode.application.teams.ports import CandidacyRepository
from nextnode.application.teams.replacement import (
    LEAD_UNRESPONSIVE_DAYS,
    PROJECT_NOT_FOUND,
    ReplacementDeps,
    lead_unresponsive,
)
from nextnode.domain.errors import ConflictError, ForbiddenError, NotFoundError
from nextnode.domain.start_gate import MilestoneStatus, accepted_offer
from nextnode.domain.teams import CandidacyKind

LOST = {
    "left": "You left this team, so its chat, files and updates are closed to you.",
    "removed": "The Team Lead removed you from this team, so its chat, files and updates are closed to you.",
    "lead_replaced": (
        "The client approved a new Team Lead, so this project's chat, files and updates are closed to you."
    ),
}


@dataclass(frozen=True)
class SeatView:
    account_id: int
    display_name: str
    role: str
    state: str
    skills: list[str]
    joined_at: str
    ended_at: str | None


@dataclass(frozen=True)
class CandidateView:
    account_id: int
    display_name: str
    source: str  # applicant | invited
    at: str


@dataclass(frozen=True)
class ProposalView:
    id: int
    candidate: dict
    proposed_by: str
    proposed_at: str
    client_decision: str  # pending | approved | declined
    offer_version: int | None


@dataclass(frozen=True)
class TeamChangesView:
    """The frontend's ``TeamChangesSnapshot`` (``situation`` worked out here), plus the viewer's actions."""

    situation: str  # steady | member_left | lead_unresponsive | lead_proposed
    as_of: str
    viewer_role: str
    team_size: int | None
    open_spots: int
    seats: list[SeatView]
    candidates: list[CandidateView]
    lead_last_active_at: str | None
    lead_unresponsive: bool
    proposal: ProposalView | None
    actions: list[str]  # leave | remove_member | propose_lead | decide_proposal | sign_offer


def role_on(record: ProjectRecord, actor: Actor) -> str | None:
    if record.team.is_lead(actor.account_id):
        return "lead"
    if record.team.is_member(actor.account_id):
        return "member"
    if record.project.is_client_project and actor.account_id == record.project.owner_account_id:
        return "client"
    return None


class ReplacementViews:
    def __init__(self, deps: ReplacementDeps, candidacies: CandidacyRepository, deposit_percent: int) -> None:
        self._d = deps
        self._candidacies = candidacies
        self._percent = deposit_percent

    def _load(self, actor: Actor, project_id: int) -> tuple[ProjectRecord, str]:
        record = self._d.projects.get(project_id)
        if record is None:
            raise NotFoundError(PROJECT_NOT_FOUND)
        role = role_on(record, actor)
        if role is None:
            self.refuse_former(actor, project_id)
            raise NotFoundError(PROJECT_NOT_FOUND)
        return record, role

    def refuse_former(self, actor: Actor, project_id: int) -> None:
        """Someone who left, was removed or was replaced gets FORBIDDEN with why and when."""
        if actor.account_id is None:
            return
        former = next(
            (f for f in self._d.memberships.former(actor.account_id) if f.project_id == project_id), None
        )
        if former is not None:
            raise ForbiddenError(LOST[former.reason.value], former.reason, former.ended_at)

    # --- the Team tab ----------------------------------------------------------------------------

    def team_changes(self, actor: Actor, project_id: int) -> TeamChangesView:
        record, role = self._load(actor, project_id)
        d, team = self._d, record.team
        seats = d.memberships.seats(project_id)
        pending = [c for c in self._candidacies.pending_for_project(project_id)]
        names = d.names.names(sorted({c.developer_account_id for c in pending}))
        candidates = [
            CandidateView(
                c.developer_account_id,
                names.get(c.developer_account_id, "A developer"),
                "applicant" if c.kind is CandidacyKind.APPLICATION else "invited",
                c.created_at.isoformat() if c.created_at else "",
            )
            for c in pending
        ]
        last = d.activity.last_active_at(project_id)
        quiet = team.lead_account_id is None or lead_unresponsive(d, project_id)
        proposal = d.proposals.latest(project_id)
        offer = accepted_offer(d.offers.for_project(project_id))
        proposal_view = None
        if proposal is not None and proposal.id is not None and proposal.status != "declined":
            pnames = d.names.names([proposal.candidate_account_id, proposal.proposed_by_account_id])
            proposal_view = ProposalView(
                proposal.id,
                {
                    "account_id": proposal.candidate_account_id,
                    "display_name": pnames.get(proposal.candidate_account_id, ""),
                },
                pnames.get(proposal.proposed_by_account_id, ""),
                proposal.proposed_at.isoformat(),
                proposal.status,
                offer.version if offer else None,
            )
        if proposal is not None and proposal.status == "pending":
            situation = "lead_proposed"
        elif quiet and record.project.is_client_project and team.status.value == "active":
            situation = "lead_unresponsive"
        elif any(s.state in ("left", "removed") for s in seats) and team.open_spots > 0:
            situation = "member_left"
        else:
            situation = "steady"
        return TeamChangesView(
            situation=situation,
            as_of=d.clock.now().isoformat(),
            viewer_role=role,
            team_size=team.team_size,
            open_spots=team.open_spots,
            seats=[
                SeatView(
                    s.account_id,
                    s.display_name,
                    s.role,
                    s.state,
                    list(s.skills),
                    s.joined_at.isoformat(),
                    s.ended_at.isoformat() if s.ended_at else None,
                )
                for s in seats
            ],
            candidates=candidates,
            lead_last_active_at=last.isoformat() if last else None,
            lead_unresponsive=quiet,
            proposal=proposal_view,
            actions=self._actions(record, role, quiet, proposal),
        )

    def _actions(self, record: ProjectRecord, role: str, quiet: bool, proposal) -> list[str]:
        team, actions = record.team, []
        active = team.status.value == "active"
        pending = proposal is not None and proposal.status == "pending"
        if active and role in ("lead", "member") and (role == "member" or record.project.is_client_project):
            actions.append("leave")
        if active and role == "lead" and team.member_account_ids:
            actions.append("remove_member")
        if (
            active
            and record.project.is_client_project
            and not pending
            and (role == "lead" or (role == "member" and quiet))
        ):
            actions.append("propose_lead")
        if role == "client" and pending:
            actions.append("decide_proposal")
        if (
            role == "lead"
            and proposal is not None
            and proposal.status == "approved"
            and proposal.id is not None
            and self._d.signatures.signed_at(proposal.id) is None
        ):
            actions.append("sign_offer")
        return actions

    # --- the new Lead's signing screen -------------------------------------------------------------

    def resign(self, actor: Actor, project_id: int) -> dict:
        """The frontend's ``LeadResignSnapshot`` for the new Lead and the client."""
        record, role = self._load(actor, project_id)
        d = self._d
        proposal = d.proposals.latest(project_id)
        if proposal is None or proposal.status == "declined" or proposal.id is None:
            raise ConflictError("No new Team Lead has been proposed for this project.")
        offer = accepted_offer(d.offers.for_project(project_id))
        if offer is None:
            raise ConflictError("This project has no accepted offer yet.")
        people = [
            proposal.candidate_account_id,
            proposal.proposed_by_account_id,
            record.project.owner_account_id,
        ]
        if proposal.outgoing_lead_account_id is not None:
            people.append(proposal.outgoing_lead_account_id)
        people.append(offer.signed_by_account_id)
        names = d.names.names(people)

        def person(account_id: int | None) -> dict | None:
            return (
                None
                if account_id is None
                else {"account_id": account_id, "display_name": names.get(account_id, "")}
            )

        signed = d.signatures.signed_at(proposal.id)
        situation = (
            "signed"
            if signed
            else ("ready_to_sign" if proposal.status == "approved" else "awaiting_approval")
        )
        plan = offer.plan.milestones if offer.plan else ()
        return {
            "situation": situation,
            "as_of": d.clock.now().isoformat(),
            "viewer_role": role,
            "outgoing_lead": person(proposal.outgoing_lead_account_id),
            "new_lead": person(proposal.candidate_account_id),
            "client": person(record.project.owner_account_id),
            "proposed_by": names.get(proposal.proposed_by_account_id, ""),
            "proposed_at": proposal.proposed_at.isoformat(),
            "approved_at": proposal.decided_at.isoformat()
            if proposal.status == "approved" and proposal.decided_at
            else None,
            "offer": asdict(
                OfferView.of(
                    offer,
                    names.get(offer.signed_by_account_id, ""),
                    names.get(record.project.owner_account_id, ""),
                    self._percent,
                )
            ),
            "signatures": [
                {
                    "lead": person(offer.signed_by_account_id),
                    "kind": "original",
                    "signed_at": offer.signed_at.isoformat(),
                },
                {
                    "lead": person(proposal.candidate_account_id),
                    "kind": "replacement",
                    "signed_at": signed.isoformat() if signed else None,
                },
            ],
            "milestones": {
                "approved": sum(1 for m in plan if m.status is MilestoneStatus.COMPLETED),
                "total": len(plan),
            },
            "lead_unresponsive_days": LEAD_UNRESPONSIVE_DAYS,
        }
