"""NN-43 (#186): "Interested" requests and project handover. The rules alone,
then the whole flow over REST with real PostgreSQL."""

from dataclasses import replace
from datetime import UTC, date, datetime

import pytest
from rest_framework.test import APIClient

from nextnode.domain.errors import ConflictError, ForbiddenError, InvalidStateTransitionError, ValidationError
from nextnode.domain.interest import Handover, HandoverStatus, InterestRequest, InterestStatus
from nextnode.domain.projects import Project, ProjectDetails, ProjectKind, ProjectStatus, Team
from nextnode.infrastructure.container import get_container, override_container
from nextnode.infrastructure.persistence.models import ConversationModel, ProjectModel
from nextnode.infrastructure.persistence.notification_models import NotificationModel
from tests.conversation_fakes import make_account

NOW = datetime(2026, 12, 2, 12, tzinfo=UTC)
LEAD, DEV, CLIENT = 1, 2, 9


def _idea(status=ProjectStatus.POSTED, kind=ProjectKind.DEVELOPER) -> tuple[Project, Team]:
    budget = 200_000 if kind is ProjectKind.CLIENT else None
    details = ProjectDetails(
        "Habit tracker", "A small open-source habit tracker.", (), date(2027, 1, 1), budget
    )
    project = Project(7, kind, LEAD, status, details)
    return project, replace(Team.for_new_project(LEAD), id=3, project_id=7, member_account_ids=(DEV,))


def _accepted(developer=DEV) -> InterestRequest:
    project, team = _idea()
    request = replace(InterestRequest.send(project, team, CLIENT, developer, "  I'd like this.  "), id=5)
    return request.accept(developer, conversation_id=None, at=NOW)  # type: ignore[arg-type]


# --- the rules ------------------------------------------------------------------------------------------


def test_a_request_goes_to_someone_on_the_team_with_a_message():
    project, team = _idea()
    sent = InterestRequest.send(project, team, CLIENT, DEV, "  I'd like this.  ")
    assert (sent.message, sent.status) == ("I'd like this.", InterestStatus.PENDING)
    with pytest.raises(ValidationError):
        InterestRequest.send(project, team, CLIENT, 42, "Hello")
    with pytest.raises(ValidationError):
        InterestRequest.send(project, team, CLIENT, DEV, "   ")


@pytest.mark.parametrize(
    ("status", "kind"),
    [(ProjectStatus.COMPLETED, ProjectKind.DEVELOPER), (ProjectStatus.POSTED, ProjectKind.CLIENT)],
)
def test_only_running_developer_projects_draw_interest(status, kind):
    project, team = _idea(status, kind)
    with pytest.raises(ConflictError):
        InterestRequest.send(project, team, CLIENT, LEAD, "Hello")


def test_only_the_developer_written_to_answers_and_only_once():
    project, team = _idea()
    sent = replace(InterestRequest.send(project, team, CLIENT, DEV, "Hello"), id=5)
    with pytest.raises(ForbiddenError):
        sent.decline(LEAD, NOW)
    declined = sent.decline(DEV, NOW)
    assert not declined.is_live
    with pytest.raises(InvalidStateTransitionError):
        declined.decline(DEV, NOW)


def test_a_member_brings_in_the_lead_once_and_a_lead_needs_no_one():
    _, team = _idea()
    accepted = _accepted()
    assert not accepted.lead_is_in(team)
    joined = accepted.request_lead(DEV, team)
    assert joined.lead_is_in(team)
    with pytest.raises(ConflictError):
        joined.request_lead(DEV, team)
    assert _accepted(developer=LEAD).lead_is_in(team)


def test_only_the_team_lead_hands_over_after_joining_the_conversation():
    project, team = _idea()
    accepted = _accepted()
    with pytest.raises(ConflictError):  # the Lead isn't in the conversation yet
        Handover.offer(project, team, accepted, LEAD, 200_000, NOW)
    joined = accepted.request_lead(DEV, team)
    with pytest.raises(ForbiddenError):
        Handover.offer(project, team, joined, DEV, 200_000, NOW)
    with pytest.raises(ValidationError):  # below the minimum project budget
        Handover.offer(project, team, joined, LEAD, 1_000, NOW)
    offer = Handover.offer(project, team, joined, LEAD, 200_000, NOW)
    assert (offer.client_account_id, offer.status) == (CLIENT, HandoverStatus.OFFERED)


def test_the_client_accepts_or_declines_and_the_lead_withdraws():
    project, team = _idea()
    offer = replace(Handover.offer(project, team, _accepted(developer=LEAD), LEAD, 200_000, NOW), id=1)
    with pytest.raises(ForbiddenError):
        offer.accept(LEAD, NOW)
    assert offer.accept(CLIENT, NOW).status is HandoverStatus.ACCEPTED
    assert offer.decline(CLIENT, NOW).status is HandoverStatus.DECLINED
    withdrawn = offer.withdraw(LEAD, NOW)
    with pytest.raises(InvalidStateTransitionError):
        withdrawn.accept(CLIENT, NOW)


def test_handing_over_makes_a_client_project_at_posted_with_the_agreed_budget():
    project, _ = _idea(ProjectStatus.IN_PROGRESS)
    handed = project.hand_over_to(CLIENT, 250_000)
    assert (handed.kind, handed.owner_account_id, handed.status) == (
        ProjectKind.CLIENT,
        CLIENT,
        ProjectStatus.POSTED,
    )
    assert handed.details.proposed_budget_cents == 250_000
    with pytest.raises(InvalidStateTransitionError):
        handed.hand_over_to(CLIENT, 250_000)


# --- end to end ------------------------------------------------------------------------------------------


@pytest.fixture(autouse=True)
def container(verifier):
    with override_container(token_verifier=verifier):
        yield


@pytest.fixture
def auth(make_token):
    return lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


@pytest.fixture
def api() -> APIClient:
    return APIClient()


@pytest.fixture
def people(db):
    return {
        "lead": make_account("user_lead", "Ada", "developer"),
        "dev": make_account("user_dev", "Linus", "developer"),
        "client": make_account("user_client", "Grace", "client"),
        "other": make_account("user_other", "Barbara", "client"),
    }


@pytest.fixture
def pid(people) -> int:
    details = ProjectDetails(
        "Habit tracker", "A small open-source habit tracker.", (), date(2027, 1, 1), None
    )
    c = get_container()
    record = c.projects.add(
        Project.publish(ProjectKind.DEVELOPER, people["lead"], details), Team.for_new_project(people["lead"])
    )
    c.projects.save_team(replace(record.team, member_account_ids=(people["dev"],)))
    assert record.project.id is not None
    return record.project.id


def kinds(account_id: int) -> list[str]:
    return list(NotificationModel.objects.filter(recipient_id=account_id).values_list("kind", flat=True))


@pytest.mark.django_db
def test_the_whole_flow_from_interest_to_a_client_project(api, auth, people, pid):
    # The client sees the card and writes to a developer who isn't the Lead.
    panel = api.get(f"/api/projects/{pid}/interest/", **auth("user_client")).json()["data"]
    assert (panel["viewer"], panel["can_send"]) == ("client", True)
    assert [p["account_id"] for p in panel["team"]] == [people["lead"], people["dev"]]
    sent = api.post(
        f"/api/projects/{pid}/interest/",
        {"developer_account_id": people["dev"], "message": "Can I buy this for my gym?"},
        format="json",
        **auth("user_client"),
    )
    assert sent.status_code == 201
    interest = sent.json()["data"]
    assert "interest_request" in kinds(people["dev"])
    again = api.post(
        f"/api/projects/{pid}/interest/",
        {"developer_account_id": people["lead"], "message": "Hello again"},
        format="json",
        **auth("user_client"),
    )
    assert again.status_code == 409

    # The developer sees it on the project and accepts: a conversation opens.
    incoming = api.get(f"/api/projects/{pid}/interest/", **auth("user_dev")).json()["data"]["incoming"]
    assert [(r["id"], r["actions"]) for r in incoming] == [(interest["id"], ["accept", "decline"])]
    accepted = api.post(f"/api/interest/{interest['id']}/accept/", **auth("user_dev")).json()["data"]
    chat = ConversationModel.objects.get(pk=accepted["conversation_id"])
    assert chat.subject_kind == "project_interest"
    assert accepted["actions"] == ["request_lead"]
    assert "interest_accepted" in kinds(people["client"])

    # Only the Lead can hand over, and only once they are in the conversation.
    early = api.post(
        f"/api/projects/{pid}/handover/",
        {"interest_id": interest["id"], "price_cents": 300_000},
        format="json",
        **auth("user_lead"),
    )
    assert early.status_code == 404  # the Lead can't see the request yet
    api.post(f"/api/interest/{interest['id']}/request-lead/", **auth("user_dev"))
    participants = set(chat.participants.values_list("account_id", flat=True))
    assert participants == {people["client"], people["dev"], people["lead"]}
    seen = api.get(f"/api/interest/{interest['id']}/", **auth("user_lead")).json()["data"]
    assert seen["actions"] == ["hand_over"]
    by_member = api.post(
        f"/api/projects/{pid}/handover/",
        {"interest_id": interest["id"], "price_cents": 300_000},
        format="json",
        **auth("user_dev"),
    )
    assert by_member.status_code == 403
    offered = api.post(
        f"/api/projects/{pid}/handover/",
        {"interest_id": interest["id"], "price_cents": 300_000},
        format="json",
        **auth("user_lead"),
    )
    assert offered.status_code == 201
    handover = offered.json()["data"]["handover"]
    assert handover["status"] == "offered"
    assert "handover_offered" in kinds(people["client"])

    # The client accepts: the project is theirs, Posted, with the agreed budget, and the team stays.
    stranger = api.post(f"/api/handovers/{handover['id']}/accept/", **auth("user_other"))
    assert stranger.status_code == 404
    done = api.post(f"/api/handovers/{handover['id']}/accept/", **auth("user_client"))
    assert done.json()["data"]["handover"]["status"] == "accepted"
    row = ProjectModel.objects.get(pk=pid)
    assert (row.kind, row.owner_id, row.status, row.proposed_budget_cents) == (
        "client",
        people["client"],
        "Posted",
        300_000,
    )
    record = get_container().projects.get(pid)
    assert record is not None
    assert (record.team.lead_account_id, record.team.member_account_ids) == (people["lead"], (people["dev"],))
    assert "handover_accepted" in kinds(people["lead"])


@pytest.mark.django_db
def test_developers_and_outsiders_cannot_send_and_others_cannot_answer(api, auth, people, pid):
    by_dev = api.post(
        f"/api/projects/{pid}/interest/",
        {"developer_account_id": people["lead"], "message": "Hi"},
        format="json",
        **auth("user_dev"),
    )
    assert by_dev.status_code == 403
    assert api.get(f"/api/projects/{pid}/interest/", **auth("user_dev")).json()["data"]["viewer"] == "team"
    sent = api.post(
        f"/api/projects/{pid}/interest/",
        {"developer_account_id": people["lead"], "message": "Hi"},
        format="json",
        **auth("user_client"),
    ).json()["data"]
    assert sent["actions"] == []  # the client only waits
    assert api.post(f"/api/interest/{sent['id']}/accept/", **auth("user_dev")).status_code == 404
    assert api.post(f"/api/interest/{sent['id']}/accept/", **auth("user_client")).status_code == 403


@pytest.mark.django_db
def test_the_lead_withdraws_and_can_offer_again_and_a_declined_request_lets_the_client_retry(
    api, auth, people, pid
):
    sent = api.post(
        f"/api/projects/{pid}/interest/",
        {"developer_account_id": people["lead"], "message": "Hi"},
        format="json",
        **auth("user_client"),
    ).json()["data"]
    accepted = api.post(f"/api/interest/{sent['id']}/accept/", **auth("user_lead")).json()["data"]
    assert accepted["actions"] == ["hand_over"]  # the Lead was written to, so they are already in
    body = {"interest_id": sent["id"], "price_cents": 200_000}
    first = api.post(f"/api/projects/{pid}/handover/", body, format="json", **auth("user_lead")).json()[
        "data"
    ]
    assert first["actions"] == ["withdraw_handover"]
    api.post(f"/api/handovers/{first['handover']['id']}/withdraw/", **auth("user_lead"))
    assert "handover_withdrawn" in kinds(people["client"])
    second = api.post(f"/api/projects/{pid}/handover/", body, format="json", **auth("user_lead"))
    assert second.status_code == 201
    api.post(f"/api/handovers/{second.json()['data']['handover']['id']}/decline/", **auth("user_client"))
    assert ProjectModel.objects.get(pk=pid).kind == "developer"

    other = api.post(
        f"/api/projects/{pid}/interest/",
        {"developer_account_id": people["dev"], "message": "Hello"},
        format="json",
        **auth("user_other"),
    ).json()["data"]
    api.post(f"/api/interest/{other['id']}/decline/", **auth("user_dev"))
    retry = api.post(
        f"/api/projects/{pid}/interest/",
        {"developer_account_id": people["lead"], "message": "Trying the Lead instead"},
        format="json",
        **auth("user_other"),
    )
    assert retry.status_code == 201
