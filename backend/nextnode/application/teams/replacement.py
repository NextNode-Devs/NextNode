"""Lead and member replacement on client projects (A10, #184; NN-38 #100;
stakeholder Q2; Phase 2 decisions, "Client projects: Lead and member replacement").

- A member leaves, or the Team Lead removes them: they lose access at once
  (the team chat drops them; work, files and history stay with the project),
  a spot opens, the Lead fills it from applicants or by inviting someone, and
  the client is told.
- The Lead leaves, or says nothing in the team chat for ``LEAD_UNRESPONSIVE_DAYS``:
  a member proposes a new Lead from the current members, **the client
  approves**, and the new Lead co-signs the current offer version (no new
  version; the client doesn't accept again).
- Only while the project is under way (the team is Active).
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import timedelta

from nextnode.application.conversations.ports import AccountNames, Clock
from nextnode.application.ports import Actor, Notification, NotificationCategory, NotificationSender
from nextnode.application.projects.ports import ProjectRecord, ProjectRepository, UnitOfWork
from nextnode.application.start_gate.ports import OfferRepository
from nextnode.application.teams.replacement_ports import (
    LeadActivity,
    LeadProposal,
    MembershipStore,
    ProposalStore,
    SignatureStore,
    WorkspaceRoster,
)
from nextnode.domain.errors import ConflictError, ForbiddenError, NotFoundError
from nextnode.domain.projects import TeamStatus
from nextnode.domain.start_gate import accepted_offer

LEAD_UNRESPONSIVE_DAYS = 3
PROJECT_NOT_FOUND = "We couldn't find that project."


@dataclass(frozen=True)
class ReplacementDeps:
    projects: ProjectRepository
    memberships: MembershipStore
    proposals: ProposalStore
    signatures: SignatureStore
    roster: WorkspaceRoster
    offers: OfferRepository
    activity: LeadActivity
    names: AccountNames
    notifications: NotificationSender
    clock: Clock
    uow: UnitOfWork


def lead_unresponsive(d: ReplacementDeps, project_id: int) -> bool:
    last = d.activity.last_active_at(project_id)
    return last is not None and d.clock.now() - last >= timedelta(days=LEAD_UNRESPONSIVE_DAYS)


class ReplacementCommands:
    def __init__(self, deps: ReplacementDeps) -> None:
        self._d = deps

    # --- shared ------------------------------------------------------------------------------

    def _locked(self, project_id: int) -> ProjectRecord:
        record = self._d.projects.get_for_update(project_id)
        if record is None:
            raise NotFoundError(PROJECT_NOT_FOUND)
        return record

    @staticmethod
    def _under_way(record: ProjectRecord) -> None:
        if record.team.status is not TeamStatus.ACTIVE:
            raise ConflictError("Team changes like this are for a project that's under way.")

    def _tell(self, people: list[int | None], kind: str, title: str, body: str, project_id: int) -> None:
        for person in {p for p in people if p is not None}:
            self._d.notifications.send(
                Notification(
                    person, NotificationCategory.TEAM, kind, title, body, f"/projects/{project_id}/team"
                )
            )

    def _name(self, account_id: int) -> str:
        return self._d.names.names([account_id]).get(account_id, "Someone")

    def _after_roster_change(self, project_id: int) -> None:
        stored = self._d.projects.get(project_id)
        assert stored is not None
        self._d.roster.sync(project_id, list(stored.team.participant_ids))

    # --- leaving and removing ------------------------------------------------------------------

    def leave(self, actor: Actor, project_id: int) -> None:
        d = self._d
        with d.uow.atomic():
            record = self._locked(project_id)
            me = actor.account_id
            team = record.team
            if me is None or not (team.is_lead(me) or team.is_member(me)):
                raise NotFoundError(PROJECT_NOT_FOUND)
            self._under_way(record)
            if team.is_lead(me) and not record.project.is_client_project:
                raise ConflictError("On your own project idea, choose an Assistant Lead instead of leaving.")
            now = d.clock.now()
            d.memberships.end(project_id, me, "left", now, me)
            d.projects.save_team(team.without_lead() if team.is_lead(me) else team.without_member(me))
            self._after_roster_change(project_id)
            name, title = self._name(me), record.project.details.title
            if team.is_lead(me):
                others = [*team.member_account_ids, record.project.owner_account_id]
                self._tell(
                    others,
                    "lead_left",
                    "The Team Lead left",
                    f"{name} left {title}. Propose a new Team Lead.",
                    project_id,
                )
            else:
                others = [team.lead_account_id, record.project.owner_account_id]
                self._tell(
                    others, "member_left", f"{name} left the team", f"A spot is open on {title}.", project_id
                )

    def remove(self, actor: Actor, project_id: int, member_id: int) -> None:
        d = self._d
        with d.uow.atomic():
            record = self._locked(project_id)
            team = record.team
            team.ensure_lead(actor.account_id, "remove members")
            self._under_way(record)
            if member_id == actor.account_id:
                raise ConflictError("To step down, propose a new Team Lead instead.")
            now = d.clock.now()
            removed = team.without_member(member_id)  # refuses someone who isn't a member
            d.memberships.end(project_id, member_id, "removed", now, actor.account_id)
            d.projects.save_team(removed)
            self._after_roster_change(project_id)
            name, title = self._name(member_id), record.project.details.title
            self._tell(
                [member_id],
                "removed_from_team",
                "You were removed from a team",
                f"You're no longer on {title}.",
                project_id,
            )
            self._tell(
                [record.project.owner_account_id],
                "member_removed",
                f"{name} was removed",
                f"A spot is open on {title}.",
                project_id,
            )

    # --- a new Team Lead ------------------------------------------------------------------------

    def propose_lead(self, actor: Actor, project_id: int, candidate_id: int) -> LeadProposal:
        """A member (or the Lead stepping down) proposes a current member. Members may
        propose only when there is no Lead, or the Lead has been quiet for 3 days."""
        d = self._d
        with d.uow.atomic():
            record = self._locked(project_id)
            team, me = record.team, actor.account_id
            if me is None or not (team.is_lead(me) or team.is_member(me)):
                raise NotFoundError(PROJECT_NOT_FOUND)
            if not record.project.is_client_project:
                raise ConflictError("Developer projects choose an Assistant Lead instead.")
            self._under_way(record)
            quiet = team.lead_account_id is None or lead_unresponsive(d, project_id)
            if not team.is_lead(me) and not quiet:
                days = LEAD_UNRESPONSIVE_DAYS
                raise ForbiddenError(
                    f"The team can propose a new Team Lead once the Lead has been quiet for {days} days."
                )
            if not team.is_member(candidate_id):
                raise ConflictError("Propose one of the team's current members.")
            pending = d.proposals.latest(project_id)
            if pending is not None and pending.status == "pending":
                raise ConflictError("A new Team Lead is already waiting for the client's answer.")
            proposal = d.proposals.add(
                LeadProposal(project_id, candidate_id, me, team.lead_account_id, d.clock.now())
            )
            name, title = self._name(candidate_id), record.project.details.title
            self._tell(
                [record.project.owner_account_id],
                "lead_proposed",
                "A new Team Lead is proposed",
                f"The team proposes {name} to lead {title}.",
                project_id,
            )
            return proposal

    def decide(self, actor: Actor, proposal_id: int, approve: bool) -> LeadProposal:
        d = self._d
        with d.uow.atomic():
            found = d.proposals.get(proposal_id)
            if found is None:
                raise NotFoundError("We couldn't find that proposal.")
            record = self._locked(found.project_id)
            if actor.account_id != record.project.owner_account_id:
                if record.team.is_lead(actor.account_id) or record.team.is_member(actor.account_id):
                    raise ForbiddenError("Only the client approves a new Team Lead.")
                raise NotFoundError("We couldn't find that proposal.")
            proposal = d.proposals.get(proposal_id)  # again, under the lock
            assert proposal is not None
            if proposal.status != "pending":
                raise ConflictError("This proposal has already been decided.")
            now = d.clock.now()
            decided = replace(proposal, status="approved" if approve else "declined", decided_at=now)
            title = record.project.details.title
            if not approve:
                d.proposals.save(decided)
                self._tell(
                    [proposal.proposed_by_account_id],
                    "lead_declined",
                    "The client declined the proposal",
                    f"The client kept the current set-up on {title}.",
                    found.project_id,
                )
                return decided
            team = record.team
            if not team.is_member(proposal.candidate_account_id):
                raise ConflictError("That member has left the team since they were proposed.")
            old = team.lead_account_id
            if old is not None:
                d.memberships.end(found.project_id, old, "lead_replaced", now, actor.account_id)
            d.memberships.make_lead(found.project_id, proposal.candidate_account_id)
            d.projects.save_team(team.with_lead(proposal.candidate_account_id))
            d.proposals.save(decided)
            self._after_roster_change(found.project_id)
            name = self._name(proposal.candidate_account_id)
            self._tell(
                [proposal.candidate_account_id],
                "lead_approved",
                "You're the new Team Lead",
                f"Sign the current offer for {title}.",
                found.project_id,
            )
            self._tell(
                [*team.member_account_ids, old],
                "lead_changed",
                "New Team Lead",
                f"{name} now leads {title}.",
                found.project_id,
            )
            return decided

    def sign_offer(self, actor: Actor, project_id: int) -> None:
        """The approved new Lead co-signs the accepted offer version."""
        d = self._d
        with d.uow.atomic():
            record = self._locked(project_id)
            proposal = d.proposals.latest(project_id)
            if proposal is None or proposal.status != "approved" or proposal.id is None:
                raise ConflictError("There's no approved new Team Lead to sign the offer.")
            if actor.account_id != proposal.candidate_account_id or not record.team.is_lead(actor.account_id):
                raise ForbiddenError("Only the new Team Lead signs the current offer.")
            if d.signatures.signed_at(proposal.id) is not None:
                raise ConflictError("You've already signed the current offer.")
            offer = accepted_offer(d.offers.for_project(project_id))
            if offer is None or offer.id is None:
                raise ConflictError("This project has no accepted offer to sign.")
            d.signatures.add(offer.id, proposal.candidate_account_id, proposal.id, d.clock.now())
