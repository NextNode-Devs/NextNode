"""A10 (#184): Lead and member replacement on client projects, end to end with
real PostgreSQL, on a project under way (deposit confirmed by Stripe)."""

from datetime import timedelta

import pytest
from django.utils import timezone

from nextnode.application.ports import Notification
from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.payments.stripe_gateway import StripeGateway
from nextnode.infrastructure.persistence.models import (
    ConversationModel,
    ConversationParticipantModel,
    PaymentModel,
    TeamMembershipModel,
)
from nextnode.infrastructure.persistence.replacement_models import OfferCoSignatureModel
from tests.conversation_fakes import make_account
from tests.stripe_helpers import TEST_WEBHOOK_SECRET, checkout_event, sign
from tests.test_start_gate_api import START, close, make_project, send

pytestmark = pytest.mark.django_db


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
        "newcomer": make_account("user_newcomer", "Linus", "developer"),
    }
    for n in range(4):
        ids[f"dev{n}"] = make_account(f"user_dev{n}", f"Dev {n}", "developer")
    return ids


@pytest.fixture
def project(api, auth, people) -> int:
    """Under way: a 3-milestone plan accepted and the deposit confirmed by Stripe."""
    pid = make_project(people)
    close(api, auth, pid)
    rows = [
        {"title": f"M{n}", "amount_cents": a, "due_date": (START + timedelta(days=20 * n)).isoformat()}
        for n, a in ((1, 300_000), (2, 400_000), (3, 300_000))
    ]
    offer = send(api, auth, pid, milestones=rows).json()["data"]["offers"][0]
    api.post(
        f"/api/offers/{offer['id']}/accept/",
        {"deposit_release_milestone": 1},
        format="json",
        **auth("user_client"),
    )
    payment = PaymentModel.objects.create(
        project_id=pid,
        offer_version_id=offer["id"],
        type="deposit",
        amount_cents=200_000,
        currency="cad",
        checkout_session_id="cs_test_1",
    )
    payload = checkout_event(str(payment.id), amount=200_000)
    api.post(
        "/api/payments/stripe/webhook/",
        data=payload,
        content_type="application/json",
        HTTP_STRIPE_SIGNATURE=sign(payload),
    )
    return pid


def changes(api, auth, project, sub):
    return api.get(f"/api/projects/{project}/team/changes/", **auth(sub))


def in_chat(project) -> set[int]:
    chat = ConversationModel.objects.get(subject_kind="project_workspace", subject_id=str(project))
    return set(
        ConversationParticipantModel.objects.filter(conversation=chat).values_list("account_id", flat=True)
    )


def make_lead_quiet(project, days=4) -> None:
    ConversationModel.objects.filter(subject_kind="project_workspace", subject_id=str(project)).update(
        created_at=timezone.now() - timedelta(days=days)
    )


def test_a_member_leaves_loses_access_and_a_replacement_fills_the_spot(api, auth, project, people, notes):
    assert people["dev0"] in in_chat(project)
    assert api.post(f"/api/projects/{project}/team/leave/", **auth("user_dev0")).status_code == 200
    assert people["dev0"] not in in_chat(project)
    assert (
        TeamMembershipModel.objects.get(team__project_id=project, account_id=people["dev0"]).status == "left"
    )
    assert {n.kind for n in notes.sent if n.kind == "member_left"} == {"member_left"}

    # They lose access straight away, and are told why and when.
    gone = changes(api, auth, project, "user_dev0")
    assert gone.status_code == 403
    assert gone.json()["error"]["details"]["reason"] == "left"
    dash = api.get("/api/dashboard/", **auth("user_dev0")).json()["data"]["projects"]
    assert [(p["project"]["id"], p["has_access"]) for p in dash] == [(project, False)]

    lead_view = changes(api, auth, project, "user_lead").json()["data"]
    assert (lead_view["situation"], lead_view["open_spots"]) == ("member_left", 1)
    assert [s["state"] for s in lead_view["seats"] if s["account_id"] == people["dev0"]] == ["left"]

    # The Lead fills the spot from an applicant; the replacement joins the team chat.
    applied = api.post(f"/api/projects/{project}/team/applications/", **auth("user_newcomer"))
    assert applied.status_code == 201, applied.json()
    assert [c["source"] for c in changes(api, auth, project, "user_lead").json()["data"]["candidates"]] == [
        "applicant"
    ]
    accepted = api.post(f"/api/team-applications/{applied.json()['data']['id']}/accept/", **auth("user_lead"))
    assert accepted.status_code == 200, accepted.json()
    assert people["newcomer"] in in_chat(project)
    assert changes(api, auth, project, "user_lead").json()["data"]["situation"] == "steady"


def test_the_lead_removes_a_member(api, auth, project, people):
    assert (
        api.post(
            f"/api/projects/{project}/team/members/{people['dev1']}/remove/", **auth("user_dev0")
        ).status_code
        == 403
    )
    assert (
        api.post(
            f"/api/projects/{project}/team/members/{people['lead']}/remove/", **auth("user_lead")
        ).status_code
        == 409
    )
    assert (
        api.post(
            f"/api/projects/{project}/team/members/{people['dev1']}/remove/", **auth("user_lead")
        ).status_code
        == 200
    )
    refused = changes(api, auth, project, "user_dev1")
    assert (refused.status_code, refused.json()["error"]["details"]["reason"]) == (403, "removed")
    assert people["dev1"] not in in_chat(project)


def test_a_quiet_lead_is_replaced_with_the_clients_approval_and_the_new_lead_signs(
    api, auth, project, people
):
    propose = lambda sub, who: api.post(  # noqa: E731
        f"/api/projects/{project}/team/lead-proposals/",
        {"candidate_account_id": people[who]},
        format="json",
        **auth(sub),
    )
    assert propose("user_dev0", "dev1").status_code == 403  # the Lead is active
    make_lead_quiet(project)
    view = changes(api, auth, project, "user_dev0").json()["data"]
    assert (view["situation"], "propose_lead" in view["actions"]) == ("lead_unresponsive", True)
    assert propose("user_dev0", "newcomer").status_code == 409  # not on the team
    made = propose("user_dev0", "dev1")
    assert made.status_code == 201, made.json()
    assert propose("user_dev2", "dev2").status_code == 409  # one at a time
    proposal = made.json()["data"]["id"]
    assert "decide_proposal" in changes(api, auth, project, "user_client").json()["data"]["actions"]

    assert api.post(f"/api/lead-proposals/{proposal}/approve/", **auth("user_dev2")).status_code == 403
    approved = api.post(f"/api/lead-proposals/{proposal}/approve/", **auth("user_client"))
    assert approved.json()["data"]["status"] == "approved"
    old = changes(api, auth, project, "user_lead")
    assert (old.status_code, old.json()["error"]["details"]["reason"]) == (403, "lead_replaced")
    assert people["lead"] not in in_chat(project)

    screen = api.get(f"/api/projects/{project}/team/sign-offer/", **auth("user_dev1")).json()["data"]
    assert (
        screen["situation"],
        screen["new_lead"]["display_name"],
        screen["outgoing_lead"]["display_name"],
    ) == (
        "ready_to_sign",
        "Dev 1",
        "Ada",
    )
    assert screen["offer"]["status"] == "accepted" and screen["milestones"] == {"approved": 0, "total": 3}
    assert api.post(f"/api/projects/{project}/team/sign-offer/", **auth("user_dev2")).status_code == 403
    signed = api.post(f"/api/projects/{project}/team/sign-offer/", **auth("user_dev1"))
    assert signed.status_code == 200 and signed.json()["data"]["situation"] == "signed"
    assert OfferCoSignatureModel.objects.count() == 1
    assert api.post(f"/api/projects/{project}/team/sign-offer/", **auth("user_dev1")).status_code == 409


def test_when_the_lead_leaves_the_team_proposes_straight_away_and_the_client_can_decline(
    api, auth, project, people
):
    assert api.post(f"/api/projects/{project}/team/leave/", **auth("user_lead")).status_code == 200
    view = changes(api, auth, project, "user_dev0").json()["data"]
    assert view["lead_unresponsive"] is True
    made = api.post(
        f"/api/projects/{project}/team/lead-proposals/",
        {"candidate_account_id": people["dev2"]},
        format="json",
        **auth("user_dev0"),
    )
    assert made.status_code == 201
    declined = api.post(f"/api/lead-proposals/{made.json()['data']['id']}/decline/", **auth("user_client"))
    assert declined.json()["data"]["status"] == "declined"
    assert (
        TeamMembershipModel.objects.get(team__project_id=project, account_id=people["dev2"]).role == "member"
    )


def test_outsiders_and_projects_not_under_way(api, auth, people, project):
    assert changes(api, auth, project, "user_newcomer").status_code == 404
    assert api.get(f"/api/projects/{project}/team/changes/").status_code == 401
    waiting = make_project(people, members=1)
    assert api.post(f"/api/projects/{waiting}/team/leave/", **auth("user_dev0")).status_code == 409
