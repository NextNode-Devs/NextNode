"""A7 (#181): finishing a client project, end to end with real PostgreSQL.
Every milestone approved -> Completed -> the client's final approval ->
project and team archived, chat read-only, "Shipped projects" on each
member's portfolio (never a confidential project)."""

from datetime import timedelta

import pytest

from nextnode.application.ports import Notification
from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.payments.stripe_gateway import StripeGateway
from nextnode.infrastructure.persistence.closing_models import FinalApprovalModel, ShippedProjectModel
from nextnode.infrastructure.persistence.models import (
    ConversationModel,
    PaymentModel,
    ProjectModel,
    TeamModel,
)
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
        "stranger": make_account("user_stranger", "Edsger", "developer"),
    }
    for n in range(4):
        ids[f"dev{n}"] = make_account(f"user_dev{n}", f"Dev {n}", "developer")
    return ids


@pytest.fixture
def started(api, auth, people) -> int:
    """A client project with a 3-milestone plan (CAD 10,000, 20 % deposit), deposit confirmed."""
    project = make_project(people)
    close(api, auth, project)
    rows = [
        {
            "title": f"Milestone {n}",
            "amount_cents": a,
            "due_date": (START + timedelta(days=20 * n)).isoformat(),
        }
        for n, a in ((1, 300_000), (2, 400_000), (3, 300_000))
    ]
    offer = send(api, auth, project, milestones=rows).json()["data"]["offers"][0]
    api.post(
        f"/api/offers/{offer['id']}/accept/",
        {"deposit_release_milestone": 1},
        format="json",
        **auth("user_client"),
    )
    payment = PaymentModel.objects.create(
        project_id=project,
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
    assert ProjectModel.objects.get(pk=project).status == "InProgress"
    return project


def approve_all(api, auth, project) -> None:
    for _ in range(3):
        board = api.get(f"/api/projects/{project}/milestones/reviews/", **auth("user_lead")).json()["data"]
        current = next(m for m in board["milestones"] if m["status"] == "in_progress")
        api.post(
            f"/api/milestones/{current['id']}/submit/", {"note": "Ready."}, format="json", **auth("user_lead")
        )
        api.post(f"/api/milestones/{current['id']}/approve/", {}, format="json", **auth("user_client"))


def closing(api, auth, project, sub="user_client"):
    return api.get(f"/api/projects/{project}/closing/", **auth(sub))


def approve(api, auth, project, sub="user_client"):
    return api.post(f"/api/projects/{project}/final-approval/", **auth(sub))


def shipped(api, auth, account_id, sub):
    return api.get(f"/api/developers/{account_id}/shipped-projects/", **auth(sub)).json()["data"]


def test_from_the_last_milestone_to_archived_and_shipped(api, auth, started, people, notes):
    before = closing(api, auth, started).json()["data"]
    assert (before["stage"], before["can_give_final_approval"]) == ("milestones_open", False)
    assert approve(api, auth, started).status_code == 409  # milestones still open

    approve_all(api, auth, started)
    assert ProjectModel.objects.get(pk=started).status == "Completed"
    assert notes.sent[-1].kind == "final_approval_waiting"
    ready = closing(api, auth, started).json()["data"]
    assert (ready["stage"], ready["can_give_final_approval"]) == ("awaiting_final_approval", True)
    assert (ready["total_cents"], ready["deposit_cents"], ready["final_payment_cents"]) == (
        1_000_000,
        200_000,
        800_000,
    )
    assert ready["currency"] == "CAD"
    assert all(m["approved_at"] for m in ready["milestones"])
    assert closing(api, auth, started, "user_lead").json()["data"]["can_give_final_approval"] is False

    done = approve(api, auth, started)
    assert done.status_code == 200, done.json()
    data = done.json()["data"]
    assert data["stage"] == "archived" and data["archived_at"] == data["final_approved_at"] is not None
    assert ProjectModel.objects.get(pk=started).status == "Archived"
    assert TeamModel.objects.get(project_id=started).status == "archived"
    assert FinalApprovalModel.objects.get(project_id=started).final_payment_cents == 800_000
    chat = ConversationModel.objects.get(subject_kind="project_workspace", subject_id=str(started))
    assert chat.status == "closed"

    # Every member and the Lead get a portfolio entry, readable by anyone signed in.
    assert ShippedProjectModel.objects.filter(project_id=started).count() == 5
    lead = shipped(api, auth, people["lead"], "user_client")
    assert [(p["project_id"], p["role"], p["title"]) for p in lead["results"]] == [
        (started, "lead", "Booking app")
    ]
    assert lead["hidden_confidential_count"] is None  # only the owner is told
    assert shipped(api, auth, people["dev0"], "user_dev0")["results"][0]["role"] == "member"
    assert {n.kind for n in notes.sent[-5:]} == {"project_archived"}

    assert approve(api, auth, started).status_code == 409  # once only


def test_a_confidential_project_is_never_on_a_portfolio(api, auth, started, people):
    ProjectModel.objects.filter(pk=started).update(confidential=True)
    approve_all(api, auth, started)
    assert approve(api, auth, started).status_code == 200
    assert shipped(api, auth, people["lead"], "user_client")["results"] == []
    mine = shipped(api, auth, people["lead"], "user_lead")
    assert (mine["results"], mine["hidden_confidential_count"]) == ([], 1)


def test_who_can_see_and_give_final_approval(api, auth, started):
    approve_all(api, auth, started)
    assert approve(api, auth, started, "user_lead").status_code == 403
    assert approve(api, auth, started, "user_dev0").status_code == 403
    assert approve(api, auth, started, "user_stranger").status_code == 404
    assert closing(api, auth, started, "user_stranger").status_code == 404
    assert api.post(f"/api/projects/{started}/final-approval/").status_code == 401
    assert ProjectModel.objects.get(pk=started).status == "Completed"
