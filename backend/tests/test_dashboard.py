"""A5 (#179): GET /api/dashboard/ end to end with real PostgreSQL. A client
project goes from an offer waiting to a deposit confirmed by Stripe and a
milestone waiting for the client's check; each person's dashboard shows their
role, the progress bar, what needs them and their inbox."""

from datetime import timedelta

import pytest
from django.utils import timezone

from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.payments.stripe_gateway import StripeGateway
from nextnode.infrastructure.persistence.models import PaymentModel
from tests.conversation_fakes import make_account
from tests.stripe_helpers import TEST_WEBHOOK_SECRET, checkout_event, sign
from tests.test_start_gate_api import START, close, make_project, send

pytestmark = pytest.mark.django_db


@pytest.fixture
def auth(make_token, verifier):
    gateway = StripeGateway("sk_test_unused", TEST_WEBHOOK_SECRET)
    with override_container(token_verifier=verifier, payment_gateway=gateway):
        yield lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


@pytest.fixture
def people(db):
    ids = {
        "client": make_account("user_client", "Grace", "client"),
        "lead": make_account("user_lead", "Ada", "developer"),
        "stranger": make_account("user_stranger", "Edsger", "developer"),
    }
    for n in range(4):
        ids[f"dev{n}"] = make_account(f"user_dev{n}", f"Dev {n}", "developer")
    return ids


def rows(*amounts: int) -> list[dict]:
    return [
        {
            "title": f"Milestone {n + 1}",
            "amount_cents": a,
            "due_date": (START + timedelta(days=20 * (n + 1))).isoformat(),
        }
        for n, a in enumerate(amounts)
    ]


def dashboard(api, auth, sub):
    response = api.get("/api/dashboard/", **auth(sub))
    assert response.status_code == 200, response.json()
    return response.json()["data"]


def kinds(data) -> list[str]:
    return [item["kind"] for item in data["attention"]]


def pay_deposit(api, project: int, offer_id: int) -> None:
    payment = PaymentModel.objects.create(
        project_id=project,
        offer_version_id=offer_id,
        type="deposit",
        amount_cents=200_000,
        currency="cad",
        checkout_session_id="cs_test_1",
    )
    payload = checkout_event(str(payment.id), amount=200_000)
    hook = api.post(
        "/api/payments/stripe/webhook/",
        data=payload,
        content_type="application/json",
        HTTP_STRIPE_SIGNATURE=sign(payload),
    )
    assert hook.json()["data"]["result"] == "completed"


def test_a_client_project_from_offer_to_a_milestone_waiting(api, auth, people):
    project = make_project(people)
    close(api, auth, project)
    offer = send(api, auth, project, milestones=rows(300_000, 400_000, 300_000)).json()["data"]["offers"][0]

    # The offer is waiting: the client is asked to answer it.
    client = dashboard(api, auth, "user_client")
    (row,) = client["projects"]
    assert (row["project"]["id"], row["role"], row["has_access"], row["progress"]) == (
        project,
        "client",
        True,
        None,
    )
    assert row["needs_lead"] is False  # Ada leads it
    assert kinds(client) == ["review_offer"]
    assert client["attention"][0]["text"] == "Version 1 of the Team Lead's offer is waiting for your answer."

    api.post(
        f"/api/offers/{offer['id']}/accept/",
        {"deposit_release_milestone": 1},
        format="json",
        **auth("user_client"),
    )
    pay_deposit(api, project, offer["id"])

    # Started: the progress bar shows milestone 1 in progress and the deposit paid.
    progress = dashboard(api, auth, "user_client")["projects"][0]["progress"]
    assert progress == {
        "milestones_done": 0,
        "milestones_total": 3,
        "next_milestone": {
            "sequence": 1,
            "title": "Milestone 1",
            "due_date": (START + timedelta(days=20)).isoformat(),
            "status": "in_progress",
        },
        "paid_cents": 200_000,
        "total_cents": 1_000_000,
    }

    m1 = api.get(f"/api/projects/{project}/milestones/reviews/", **auth("user_lead")).json()["data"][
        "milestones"
    ][0]["id"]
    api.post(f"/api/milestones/{m1}/submit/", {"note": "Designs ready."}, format="json", **auth("user_lead"))
    client = dashboard(api, auth, "user_client")
    assert kinds(client) == ["review_milestone"]
    assert client["attention"][0]["link"] == f"/projects/{project}/milestones"

    api.post(f"/api/milestones/{m1}/approve/", {}, format="json", **auth("user_client"))
    after = dashboard(api, auth, "user_client")
    assert kinds(after) == []
    assert (
        after["projects"][0]["progress"]["milestones_done"],
        after["projects"][0]["progress"]["next_milestone"]["sequence"],
    ) == (1, 2)


def test_paid_counts_every_confirmed_payment_and_takes_off_a_refund(api, auth, people):
    project = make_project(people)
    close(api, auth, project)
    offer = send(api, auth, project, milestones=rows(300_000, 400_000, 300_000)).json()["data"]["offers"][0]
    api.post(
        f"/api/offers/{offer['id']}/accept/",
        {"deposit_release_milestone": 1},
        format="json",
        **auth("user_client"),
    )

    def paid() -> int:
        return dashboard(api, auth, "user_client")["projects"][0]["progress"]["paid_cents"]

    assert paid() == 0
    pay_deposit(api, project, offer["id"])
    final = PaymentModel.objects.create(
        project_id=project,
        offer_version_id=offer["id"],
        type="final",
        amount_cents=800_000,
        currency="cad",
        checkout_session_id="cs_test_2",
    )
    assert paid() == 200_000  # started in Checkout, not confirmed
    PaymentModel.objects.filter(pk=final.pk).update(status="completed", completed_at=timezone.now())
    assert paid() == 1_000_000

    deposit = PaymentModel.objects.filter(project_id=project, type="deposit")
    deposit.update(refund_status="pending")
    assert paid() == 1_000_000  # Stripe hasn't confirmed the refund
    deposit.update(refund_status="refunded", refunded_at=timezone.now())
    assert paid() == 800_000


def test_a_posted_brief_says_it_needs_a_team_lead(api, auth, people):
    created = api.post(
        "/api/projects/",
        {
            "title": "Booking app",
            "description": "Online booking for a small clinic, with reminders.",
            "tech_stack": ["React"],
            "target_delivery_date": (START + timedelta(days=200)).isoformat(),
            "proposed_budget_cents": 300_000,
        },
        format="json",
        **auth("user_client"),
    )
    assert created.status_code == 201, created.json()
    (row,) = dashboard(api, auth, "user_client")["projects"]
    assert (row["project"]["status"], row["needs_lead"], row["progress"]) == ("Posted", True, None)


def test_each_person_sees_their_own_role_and_team_chat(api, auth, people):
    project = make_project(people)
    close(api, auth, project)
    offer = send(api, auth, project, milestones=rows(300_000, 400_000, 300_000)).json()["data"]["offers"][0]
    api.post(
        f"/api/offers/{offer['id']}/accept/",
        {"deposit_release_milestone": 1},
        format="json",
        **auth("user_client"),
    )
    pay_deposit(api, project, offer["id"])

    lead = dashboard(api, auth, "user_lead")
    assert [p["role"] for p in lead["projects"]] == ["lead"]
    (chat,) = [c for c in lead["conversations"] if c["tab"] == "team"]
    assert (chat["title"], chat["subtitle"], chat["unread_count"]) == ("Booking app", "Team chat", 0)
    assert [p["role"] for p in dashboard(api, auth, "user_dev0")["projects"]] == ["member"]

    # The client never gets the team chat; outsiders see nothing of it.
    assert [c for c in dashboard(api, auth, "user_client")["conversations"] if c["tab"] == "team"] == []
    stranger = dashboard(api, auth, "user_stranger")
    assert (stranger["projects"], stranger["attention"], stranger["conversations"]) == ([], [], [])


def test_the_lead_hears_about_applicants_and_a_developer_about_invitations(api, auth, people):
    from nextnode.infrastructure.persistence.models import TeamModel

    project = make_project(people, members=1)
    TeamModel.objects.filter(project_id=project).update(team_size=5)
    assert api.post(f"/api/projects/{project}/team/applications/", **auth("user_stranger")).status_code == 201
    lead = dashboard(api, auth, "user_lead")
    (waiting,) = [a for a in lead["attention"] if a["kind"] == "applicants_waiting"]
    assert waiting["text"] == "1 developer asked to join your team."
    assert [c["tab"] for c in lead["conversations"]] == ["applications"]

    invite = api.post(
        f"/api/projects/{project}/team/invitations/",
        {"developer_account_id": people["dev3"]},
        format="json",
        **auth("user_lead"),
    )
    assert invite.status_code == 201, invite.json()
    dev = dashboard(api, auth, "user_dev3")
    (item,) = dev["attention"]
    assert (item["kind"], item["text"]) == ("invitation_waiting", "Ada invited you to join this team.")


def test_the_dashboard_needs_an_onboarded_person(api, auth, people):
    assert api.get("/api/dashboard/").status_code == 401
    assert api.get("/api/dashboard/", **auth("user_new")).status_code == 403
