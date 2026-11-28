"""The container's Hire Lead wiring (#4). Moved out of ``container.py`` for its
500-line limit (A9, #183); ``Container`` inherits it, so tests still swap the
adapters with ``override_container()``."""

from __future__ import annotations

from typing import Any

from nextnode.application.hiring.lead import (
    AcceptLeadInvitation,
    ApplyToLead,
    DeclineLeadInvitation,
    GetLeadCandidacy,
    HireLeadDeps,
    HireTeamLead,
    InviteToLead,
    WithdrawLeadApplication,
)
from nextnode.application.hiring.queries import ListMyLeadCandidacies, ListProjectLeadChats


class HireLeadWiring:
    @property
    def _hire_lead(self) -> HireLeadDeps:
        c: Any = self
        return HireLeadDeps(
            projects=c.lead_projects,
            candidacies=c.lead_candidacies,
            accounts=c.hiring_accounts,
            conversations=c.conversations,
            open_conversation=c.open_conversation,
            close_conversation=c.close_conversation,
            events=c.conversation_events,
            clock=c.clock,
            uow=c.uow,
        )

    @property
    def apply_to_lead(self) -> ApplyToLead:
        return ApplyToLead(self._hire_lead)

    @property
    def invite_to_lead(self) -> InviteToLead:
        return InviteToLead(self._hire_lead)

    @property
    def accept_lead_invitation(self) -> AcceptLeadInvitation:
        return AcceptLeadInvitation(self._hire_lead)

    @property
    def decline_lead_invitation(self) -> DeclineLeadInvitation:
        return DeclineLeadInvitation(self._hire_lead)

    @property
    def withdraw_lead_application(self) -> WithdrawLeadApplication:
        return WithdrawLeadApplication(self._hire_lead)

    @property
    def hire_team_lead(self) -> HireTeamLead:
        return HireTeamLead(self._hire_lead)

    @property
    def get_lead_candidacy(self) -> GetLeadCandidacy:
        return GetLeadCandidacy(self._hire_lead)

    @property
    def list_project_lead_chats(self) -> ListProjectLeadChats:
        c: Any = self
        return ListProjectLeadChats(self._hire_lead, c.account_names)

    @property
    def list_my_lead_candidacies(self) -> ListMyLeadCandidacies:
        c: Any = self
        return ListMyLeadCandidacies(self._hire_lead, c.account_names)
