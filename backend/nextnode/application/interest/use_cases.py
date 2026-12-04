"""Interest requests and project handover (NN-43, #186; rules in
``domain/interest``). One class, one method per endpoint; each runs in one unit
of work so the change and its notifications are saved together."""

from __future__ import annotations

from dataclasses import dataclass, replace
from uuid import UUID

from nextnode.application.accounts.lifecycle_ports import AccountStatuses
from nextnode.application.accounts.reachability import ensure_reachable
from nextnode.application.conversations.commands import OpenConversation
from nextnode.application.conversations.dto import ConversationView, conversation_opened_frame
from nextnode.application.conversations.ports import (
    AccountNames,
    Clock,
    ConversationEvents,
    ConversationRepository,
)
from nextnode.application.interest.ports import (
    ConversationMembers,
    HandoverStore,
    InterestStore,
    ProjectOwnership,
)
from nextnode.application.interest.views import (
    HandoverView,
    InterestPanelView,
    InterestView,
    PersonView,
    actions_for,
)
from nextnode.application.ports import Actor, Notification, NotificationCategory, NotificationSender
from nextnode.application.projects.ports import ProjectRecord, ProjectRepository, UnitOfWork
from nextnode.domain.accounts import Role
from nextnode.domain.conversations import Subject, SubjectKind
from nextnode.domain.errors import ConflictError, ForbiddenError, NotFoundError
from nextnode.domain.interest import Handover, InterestRequest, ensure_open_developer_project
from nextnode.domain.projects import ProjectKind

PROJECT_NOT_FOUND = "We couldn't find that project."
REQUEST_NOT_FOUND = "We couldn't find that request."
HANDOVER_NOT_FOUND = "We couldn't find that handover."


@dataclass(frozen=True)
class InterestDeps:
    projects: ProjectRepository
    requests: InterestStore
    handovers: HandoverStore
    ownership: ProjectOwnership
    members: ConversationMembers
    conversations: ConversationRepository
    open_conversation: OpenConversation
    events: ConversationEvents
    names: AccountNames
    notifications: NotificationSender
    clock: Clock
    uow: UnitOfWork
    statuses: AccountStatuses | None = None  # NN-48: no requests to deactivated or deleted people


class Interest:
    def __init__(self, deps: InterestDeps) -> None:
        self._d = deps

    # --- reading -----------------------------------------------------------------------------------

    def panel(self, actor: Actor, project_id: int) -> InterestPanelView:
        record = self._project(project_id)
        team = record.team
        me = actor.account_id
        people = [p for p in [team.lead_account_id, *team.member_account_ids] if p is not None]
        names = self._d.names.names(people)
        roster = [PersonView(p, names.get(p, "Former member")) for p in people]
        if me is not None and (team.is_lead(me) or team.is_member(me)):
            incoming = [
                r
                for r in self._d.requests.for_project(project_id)
                if r.developer_account_id == me or (team.is_lead(me) and r.lead_requested)
            ]
            return InterestPanelView(
                project_id, "team", False, None, roster, None, self._views(record, incoming, me)
            )
        if actor.role is not Role.CLIENT or me is None:
            return InterestPanelView(project_id, "other", False, None, [], None, [])
        mine = self._d.requests.live_for(project_id, me)
        reason = _why_not(record, mine is not None)
        view = self._views(record, [mine], me)[0] if mine else None
        return InterestPanelView(project_id, "client", reason is None, reason, roster, view, [])

    def get(self, actor: Actor, interest_id: int) -> InterestView:
        request = self._request(actor, interest_id)
        record = self._project(request.project_id)
        return self._views(record, [request], actor.account_id)[0]

    # --- interest requests ---------------------------------------------------------------------------

    def send(self, actor: Actor, project_id: int, developer_account_id: int, message: str) -> InterestView:
        if actor.role is not Role.CLIENT or actor.account_id is None:
            raise ForbiddenError("Only clients can send an interest request.")
        with self._d.uow.atomic():
            record = self._project(project_id, lock=True)
            ensure_reachable(self._d.statuses, [developer_account_id])
            if self._d.requests.live_for(project_id, actor.account_id) is not None:
                raise ConflictError("You already contacted this team about this project.")
            request = InterestRequest.send(
                record.project, record.team, actor.account_id, developer_account_id, message
            )
            request = self._d.requests.add(_stamped(request, self._d.clock))
            client = self._d.names.names([actor.account_id]).get(actor.account_id, "A client")
            self._notify(
                developer_account_id,
                NotificationCategory.HIRING,
                "interest_request",
                f"{client} is interested in {record.project.details.title}",
                request.message[:140],
                f"/projects/{project_id}",
            )
            return self._views(record, [request], actor.account_id)[0]

    def accept(self, actor: Actor, interest_id: int) -> InterestView:
        with self._d.uow.atomic():
            request = self._request(actor, interest_id, lock=True)
            record = self._project(request.project_id)
            ensure_open_developer_project(record.project)
            subject = Subject(SubjectKind.PROJECT_INTEREST, str(interest_id))
            chat = self._d.open_conversation.execute(
                subject, [request.client_account_id, request.developer_account_id]
            )
            request = request.accept(_id(actor), UUID(chat.id), self._d.clock.now())
            self._d.requests.save(request)
            self._notify(
                request.client_account_id,
                NotificationCategory.HIRING,
                "interest_accepted",
                f"Your request about {record.project.details.title} was accepted",
                "You can talk to the developer in your new conversation.",
                f"/conversations/{chat.id}",
            )
            return self._views(record, [request], actor.account_id)[0]

    def decline(self, actor: Actor, interest_id: int) -> InterestView:
        with self._d.uow.atomic():
            request = self._request(actor, interest_id, lock=True)
            record = self._project(request.project_id)
            request = request.decline(_id(actor), self._d.clock.now())
            self._d.requests.save(request)
            self._notify(
                request.client_account_id,
                NotificationCategory.HIRING,
                "interest_declined",
                f"Your request about {record.project.details.title} was declined",
                "You can look for other projects.",
                f"/projects/{record.project.id}",
            )
            return self._views(record, [request], actor.account_id)[0]

    def request_lead(self, actor: Actor, interest_id: int) -> InterestView:
        with self._d.uow.atomic():
            request = self._request(actor, interest_id, lock=True)
            record = self._project(request.project_id)
            lead = record.team.lead_account_id
            if lead is None or request.conversation_id is None:
                raise ConflictError("This project has no Team Lead to bring in.")
            request = request.request_lead(_id(actor), record.team)
            self._d.requests.save(request)
            self._d.members.add(request.conversation_id, lead)
            chat = self._d.conversations.get(request.conversation_id)
            if chat is not None:
                view = ConversationView.of(chat, self._d.names.names(list(chat.participant_ids)))
                self._d.events.publish((lead,), conversation_opened_frame(view))
            self._notify(
                lead,
                NotificationCategory.HIRING,
                "interest_lead_requested",
                f"You were added to a conversation about {record.project.details.title}",
                "A client is interested in your project. Only you can hand it over.",
                f"/conversations/{request.conversation_id}",
            )
            return self._views(record, [request], actor.account_id)[0]

    # --- handover ------------------------------------------------------------------------------------

    def hand_over(self, actor: Actor, project_id: int, interest_id: int, price_cents: int) -> InterestView:
        with self._d.uow.atomic():
            record = self._project(project_id, lock=True)
            request = self._request(actor, interest_id, lock=True)
            if request.project_id != project_id:
                raise NotFoundError(REQUEST_NOT_FOUND)
            if self._d.handovers.offered_for(project_id) is not None:
                raise ConflictError("This project is already offered to a client. Withdraw that offer first.")
            handover = Handover.offer(
                record.project, record.team, request, _id(actor), price_cents, self._d.clock.now()
            )
            self._d.handovers.add(handover)
            self._notify(
                request.client_account_id,
                NotificationCategory.PROJECTS,
                "handover_offered",
                f"{record.project.details.title} is ready to hand over to you",
                "Accept it to make it your project. The team stays on it.",
                f"/conversations/{request.conversation_id}",
            )
            return self._views(record, [request], actor.account_id)[0]

    def accept_handover(self, actor: Actor, handover_id: int) -> InterestView:
        with self._d.uow.atomic():
            handover = self._handover(actor, handover_id, lock=True)
            record = self._project(handover.project_id, lock=True)
            handover = handover.accept(_id(actor), self._d.clock.now())
            project = record.project.hand_over_to(handover.client_account_id, handover.price_cents)
            self._d.ownership.hand_over(project)
            self._d.handovers.save(handover)
            team = [
                p for p in [record.team.lead_account_id, *record.team.member_account_ids] if p is not None
            ]
            for person in team:
                self._notify(
                    person,
                    NotificationCategory.PROJECTS,
                    "handover_accepted",
                    f"{record.project.details.title} is now a client project",
                    "The client accepted the handover. Next, the Team Lead sends an offer.",
                    f"/projects/{handover.project_id}",
                )
            return self._after(actor, handover)

    def decline_handover(self, actor: Actor, handover_id: int) -> InterestView:
        return self._end(actor, handover_id, decline=True)

    def withdraw_handover(self, actor: Actor, handover_id: int) -> InterestView:
        return self._end(actor, handover_id, decline=False)

    def _end(self, actor: Actor, handover_id: int, *, decline: bool) -> InterestView:
        with self._d.uow.atomic():
            handover = self._handover(actor, handover_id, lock=True)
            now = self._d.clock.now()
            handover = handover.decline(_id(actor), now) if decline else handover.withdraw(_id(actor), now)
            self._d.handovers.save(handover)
            record = self._project(handover.project_id)
            to = handover.lead_account_id if decline else handover.client_account_id
            word = "declined" if decline else "withdrawn"
            self._notify(
                to,
                NotificationCategory.PROJECTS,
                f"handover_{word}",
                f"The handover of {record.project.details.title} was {word}",
                "The project stays with its team. You can keep talking in your conversation.",
                f"/projects/{handover.project_id}",
            )
            return self._after(actor, handover)

    # --- helpers -------------------------------------------------------------------------------------

    def _project(self, project_id: int, *, lock: bool = False) -> ProjectRecord:
        record = (self._d.projects.get_for_update if lock else self._d.projects.get)(project_id)
        if record is None:
            raise NotFoundError(PROJECT_NOT_FOUND)
        return record

    def _request(self, actor: Actor, interest_id: int, *, lock: bool = False) -> InterestRequest:
        """The request if the actor is its client, its developer or the project's Team Lead.
        Anyone else gets the same answer as for a missing one."""
        request = (self._d.requests.get_for_update if lock else self._d.requests.get)(interest_id)
        if request is None or actor.account_id is None:
            raise NotFoundError(REQUEST_NOT_FOUND)
        if actor.account_id in (request.client_account_id, request.developer_account_id):
            return request
        record = self._d.projects.get(request.project_id)
        if record is not None and record.team.is_lead(actor.account_id) and request.lead_requested:
            return request
        raise NotFoundError(REQUEST_NOT_FOUND)

    def _handover(self, actor: Actor, handover_id: int, *, lock: bool = False) -> Handover:
        handover = (self._d.handovers.get_for_update if lock else self._d.handovers.get)(handover_id)
        if handover is None or actor.account_id not in (handover.client_account_id, handover.lead_account_id):
            raise NotFoundError(HANDOVER_NOT_FOUND)
        return handover

    def _after(self, actor: Actor, handover: Handover) -> InterestView:
        request = self._d.requests.get(handover.interest_id)
        assert request is not None
        return self._views(self._project(handover.project_id), [request], actor.account_id)[0]

    def _views(
        self, record: ProjectRecord, requests: list[InterestRequest], me: int | None
    ) -> list[InterestView]:
        team = record.team
        people = {team.lead_account_id} | {
            p for r in requests for p in (r.client_account_id, r.developer_account_id)
        }
        names = self._d.names.names(sorted(p for p in people if p is not None))
        person = lambda i: PersonView(i, names.get(i, "NextNode User"))  # noqa: E731
        is_open = record.project.kind is ProjectKind.DEVELOPER and record.project.is_open
        views = []
        for r in requests:
            assert r.id is not None
            handover = self._d.handovers.latest_for_interest(r.id)
            views.append(
                InterestView(
                    id=r.id,
                    project_id=r.project_id,
                    project_title=record.project.details.title,
                    client=person(r.client_account_id),
                    developer=person(r.developer_account_id),
                    lead=person(team.lead_account_id) if team.lead_account_id is not None else None,
                    message=r.message,
                    status=r.status.value,
                    lead_in_conversation=r.lead_is_in(team),
                    conversation_id=str(r.conversation_id) if r.conversation_id else None,
                    created_at=r.created_at.isoformat() if r.created_at else None,
                    handover=HandoverView.of(handover) if handover else None,
                    actions=actions_for(r, handover, team, me, is_open) if me is not None else [],
                )
            )
        return views

    def _notify(
        self, to: int, category: NotificationCategory, kind: str, title: str, body: str, link: str
    ) -> None:
        self._d.notifications.send(Notification(to, category, kind, title, body, link))


def _id(actor: Actor) -> int:
    if actor.account_id is None:
        raise ForbiddenError("Finish setting up your account first.")
    return actor.account_id


def _stamped(request: InterestRequest, clock: Clock) -> InterestRequest:
    return replace(request, created_at=clock.now())


def _why_not(record: ProjectRecord, already: bool) -> str | None:
    project = record.project
    if project.kind is not ProjectKind.DEVELOPER:
        return "Only a developer's own project can be bought."
    if not project.is_open:
        return "This project isn't open any more."
    if already:
        return "You already contacted this team about this project."
    return None
