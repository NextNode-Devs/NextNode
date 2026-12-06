"""Feature changes after signing (NN-46, #189). The rules without a database,
then the Features tab over REST with real PostgreSQL: a signed client project
-> the client proposes -> the team sees it "New" until opened -> the Team Lead
accepts (revised offer Planned) or declines with a reason. Wrong role and
wrong project are refused on the server."""

from dataclasses import replace
from datetime import UTC, date, datetime

import pytest

from nextnode.application.ports import Notification
from nextnode.domain.errors import ConflictError, ForbiddenError, InvalidStateTransitionError, ValidationError
from nextnode.domain.feature_changes import FeatureChange, FeatureChangeKind, FeatureChangeStatus
from nextnode.domain.projects import Project, ProjectDetails, ProjectKind, ProjectStatus
from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.payments.stripe_gateway import StripeGateway
from nextnode.infrastructure.persistence.feature_change_models import FeatureChangeModel
from nextnode.infrastructure.persistence.models import ProjectModel
from tests.conversation_fakes import make_account
from tests.stripe_helpers import TEST_WEBHOOK_SECRET
from tests.test_start_gate_api import close, make_project, send

AT = datetime(2026, 12, 5, 12, 0, tzinfo=UTC)
CLIENT, LEAD, OTHER = 1, 2, 3
ADD = FeatureChangeKind.ADD


def project(status=ProjectStatus.ASSIGNED, kind=ProjectKind.CLIENT) -> Project:
    details = ProjectDetails("Booking app", "A booking app for a yoga studio.", (), date(2027, 6, 1), 200_000)
    return replace(Project.publish(kind, CLIENT, details), id=10, status=status)


def proposed(status=ProjectStatus.IN_PROGRESS) -> FeatureChange:
    return replace(FeatureChange.propose(project(status), CLIENT, ADD, "Add a waiting list.", AT), id=5)


# --- the rules (no database) -----------------------------------------------------------------


@pytest.mark.parametrize("status", [ProjectStatus.ASSIGNED, ProjectStatus.IN_PROGRESS])
def test_the_client_proposes_once_the_offer_is_signed(status):
    change = FeatureChange.propose(project(status), CLIENT, ADD, "  Add a   waiting list. ", AT)
    assert (change.kind, change.text, change.status, change.created_at) == (
        ADD,
        "Add a waiting list.",
        FeatureChangeStatus.PROPOSED,
        AT,
    )


@pytest.mark.parametrize("status", [ProjectStatus.POSTED, ProjectStatus.OFFER_SENT])
def test_nothing_to_change_before_the_offer_is_signed(status):
    with pytest.raises(ConflictError, match="accepted the Team Lead's offer"):
        FeatureChange.propose(project(status), CLIENT, ADD, "Add a waiting list.", AT)


@pytest.mark.parametrize("status", [ProjectStatus.COMPLETED, ProjectStatus.ARCHIVED, ProjectStatus.CLOSED])
def test_finished_projects_take_jobs_not_feature_changes(status):
    with pytest.raises(ConflictError, match="post a Job"):
        FeatureChange.propose(project(status), CLIENT, ADD, "Add a waiting list.", AT)


def test_only_the_projects_client_proposes_and_only_on_client_projects():
    with pytest.raises(ForbiddenError):
        FeatureChange.propose(project(), OTHER, ADD, "Add a waiting list.", AT)
    idea = project(ProjectStatus.IN_PROGRESS, ProjectKind.DEVELOPER)
    with pytest.raises(ConflictError, match="client projects"):
        FeatureChange.propose(idea, CLIENT, ADD, "Add a waiting list.", AT)


@pytest.mark.parametrize("text", ["", "   ", "Hi", "x" * 1001])
def test_the_change_must_be_described(text):
    with pytest.raises(ValidationError) as caught:
        FeatureChange.propose(project(), CLIENT, FeatureChangeKind.REMOVE, text, AT)
    assert list(caught.value.fields) == ["text"]


def test_the_lead_accepts_or_declines_with_a_reason_exactly_once():
    accepted = proposed().accept(project(ProjectStatus.IN_PROGRESS), LEAD, LEAD, AT)
    assert (accepted.status, accepted.decided_by_account_id, accepted.decided_at) == (
        FeatureChangeStatus.ACCEPTED,
        LEAD,
        AT,
    )
    declined = proposed().decline(project(ProjectStatus.IN_PROGRESS), LEAD, LEAD, " Out of  budget. ", AT)
    assert (declined.status, declined.decline_reason) == (FeatureChangeStatus.DECLINED, "Out of budget.")
    for decided in (accepted, declined):
        with pytest.raises(InvalidStateTransitionError):
            decided.accept(project(ProjectStatus.IN_PROGRESS), LEAD, LEAD, AT)


def test_only_the_lead_decides_and_a_decline_needs_a_reason():
    live = project(ProjectStatus.IN_PROGRESS)
    for actor in (CLIENT, OTHER):
        with pytest.raises(ForbiddenError):
            proposed().accept(live, LEAD, actor, AT)
    with pytest.raises(ForbiddenError):
        proposed().accept(live, None, LEAD, AT)  # no Lead right now
    for reason in ("", "   ", "x" * 501):
        with pytest.raises(ValidationError) as caught:
            proposed().decline(live, LEAD, LEAD, reason, AT)
        assert list(caught.value.fields) == ["reason"]


def test_a_finished_project_can_no_longer_decide():
    with pytest.raises(ConflictError):
        proposed().accept(project(ProjectStatus.COMPLETED), LEAD, LEAD, AT)


# --- over REST -------------------------------------------------------------------------------

api_tests = pytest.mark.django_db


class Recorder:
    def __init__(self) -> None:
        self.sent: list[Notification] = []

    def send(self, notification: Notification) -> None:
        self.sent.append(notification)


@pytest.fixture
def notes() -> Recorder:
    return Recorder()


@pytest.fixture
def auth(make_token, verifier, notes):
    gateway = StripeGateway("sk_test_unused", TEST_WEBHOOK_SECRET)
    with override_container(token_verifier=verifier, payment_gateway=gateway, notifications=notes):
        yield lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


@pytest.fixture
def people(db):
    ids = {
        "client": make_account("user_client", "Grace", "client"),
        "lead": make_account("user_lead", "Ada", "developer"),
        "stranger": make_account("user_stranger", "Edsger", "developer"),
        "other_client": make_account("user_other_client", "Barbara", "client"),
    }
    for n in range(4):
        ids[f"dev{n}"] = make_account(f"user_dev{n}", f"Dev {n}", "developer")
    return ids


@pytest.fixture
def signed(api, auth, people) -> int:
    """A client project whose client accepted the Lead's offer (Assigned)."""
    project_id = make_project(people)
    close(api, auth, project_id)
    offer = send(api, auth, project_id).json()["data"]["offers"][0]
    accepted = api.post(f"/api/offers/{offer['id']}/accept/", {}, format="json", **auth("user_client"))
    assert accepted.status_code == 200, accepted.json()
    return project_id


def board(api, auth, project_id, sub):
    return api.get(f"/api/projects/{project_id}/feature-changes/", **auth(sub))


def propose(
    api, auth, project_id, sub="user_client", kind="add", text="Add a waiting list for full classes."
):
    body = {"kind": kind, "text": text}
    return api.post(f"/api/projects/{project_id}/feature-changes/", body, format="json", **auth(sub))


def act(api, auth, change_id, action, sub="user_lead", **body):
    return api.post(f"/api/feature-changes/{change_id}/{action}/", body, format="json", **auth(sub))


@api_tests
def test_the_whole_path_propose_new_until_opened_accept_and_decline(api, auth, signed, notes, people):
    empty = board(api, auth, signed, "user_client").json()["data"]
    assert (empty["viewer_role"], empty["can_propose"], empty["can_decide"], empty["changes"]) == (
        "client",
        True,
        False,
        [],
    )

    created = propose(api, auth, signed)
    assert created.status_code == 201, created.json()
    change = created.json()["data"]
    assert (change["kind"], change["status"], change["proposed_by_name"], change["is_new"]) == (
        "add",
        "proposed",
        "Grace",
        False,  # the client wrote it
    )
    told = {n.recipient_account_id for n in notes.sent}
    assert told == {people["lead"], *(people[f"dev{n}"] for n in range(4))}
    assert {(n.kind, n.link) for n in notes.sent} == {("feature_change", f"/projects/{signed}/features")}

    lead_view = board(api, auth, signed, "user_lead").json()["data"]
    assert (lead_view["viewer_role"], lead_view["can_decide"], lead_view["new_count"]) == ("lead", True, 1)
    assert lead_view["changes"][0]["is_new"] is True
    member = board(api, auth, signed, "user_dev0").json()["data"]
    assert (member["viewer_role"], member["can_propose"], member["can_decide"]) == ("member", False, False)

    opened = act(api, auth, change["id"], "open", sub="user_dev0")
    assert opened.json()["data"]["is_new"] is False
    assert board(api, auth, signed, "user_dev0").json()["data"]["new_count"] == 0
    assert board(api, auth, signed, "user_dev1").json()["data"]["new_count"] == 1  # only for who opened it

    notes.sent.clear()
    accepted = act(api, auth, change["id"], "accept")
    assert accepted.status_code == 200, accepted.json()
    data = accepted.json()["data"]
    assert (data["status"], data["decided_by_name"], data["revised_offer"]) == ("accepted", "Ada", "planned")
    assert [(n.recipient_account_id, n.kind) for n in notes.sent] == [(people["client"], "feature_change")]
    again = act(api, auth, change["id"], "decline", reason="Changed my mind.")
    assert again.status_code == 409

    second = propose(api, auth, signed, kind="remove", text="Remove the gift cards page.").json()["data"]
    declined = act(api, auth, second["id"], "decline", reason="  The gift cards are half built. ")
    assert declined.status_code == 200, declined.json()
    assert (declined.json()["data"]["status"], declined.json()["data"]["decline_reason"]) == (
        "declined",
        "The gift cards are half built.",
    )
    after = board(api, auth, signed, "user_client").json()["data"]["changes"]
    assert [c["id"] for c in after] == [second["id"], change["id"]]  # newest first
    assert [c["is_new"] for c in after] == [False, False]  # the client wrote both


@api_tests
def test_wrong_role_and_wrong_project_are_refused_on_the_server(api, auth, signed):
    change = propose(api, auth, signed).json()["data"]
    assert api.get(f"/api/projects/{signed}/feature-changes/").status_code == 401
    for outsider in ("user_stranger", "user_other_client"):
        assert board(api, auth, signed, outsider).status_code == 404
        assert propose(api, auth, signed, sub=outsider).status_code == 404
        for action in ("open", "accept"):
            assert act(api, auth, change["id"], action, sub=outsider).status_code == 404
    for not_lead in ("user_client", "user_dev0"):
        assert act(api, auth, change["id"], "accept", sub=not_lead).status_code == 403
        assert act(api, auth, change["id"], "decline", sub=not_lead, reason="No.").status_code == 403
    for not_client in ("user_lead", "user_dev0"):
        assert propose(api, auth, signed, sub=not_client).status_code == 403
    assert act(api, auth, 999_999, "accept").status_code == 404
    assert FeatureChangeModel.objects.get(id=change["id"]).status == "proposed"


@api_tests
def test_validation_and_project_state_refusals(api, auth, people, signed):
    bad = propose(api, auth, signed, text="Hi")
    assert bad.status_code == 400 and "text" in bad.json()["error"]["fields"]
    assert propose(api, auth, signed, kind="rename").status_code == 400
    change = propose(api, auth, signed).json()["data"]
    no_reason = act(api, auth, change["id"], "decline", reason=" ")
    assert no_reason.status_code == 400 and "reason" in no_reason.json()["error"]["fields"]

    unsigned = make_project(people)
    refused = propose(api, auth, unsigned)
    assert refused.status_code == 409
    closed = board(api, auth, unsigned, "user_client").json()["data"]
    assert (closed["takes_changes"], closed["can_propose"]) == (False, False)
    assert "accepted the Team Lead's offer" in closed["closed_message"]

    ProjectModel.objects.filter(id=signed).update(status="Completed")
    assert propose(api, auth, signed).status_code == 409
    assert act(api, auth, change["id"], "accept").status_code == 409
    assert board(api, auth, signed, "user_lead").json()["data"]["can_decide"] is False
