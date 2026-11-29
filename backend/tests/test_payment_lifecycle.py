"""A11 (#185): NextNode receipts, Stripe's fee, cancel and refund, and the final
payment, end to end with real PostgreSQL and real signed webhooks. Stripe
itself is CI's fake gateway (no network): checkout, charge details and
refunds are answered locally, and only a signed webhook changes a status."""

import json
import re
from datetime import timedelta

import pytest

from nextnode.application.ports import Notification
from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.payments.fake_checkout import FakeCheckoutGateway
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
RECEIPT = re.compile(r"^NN-\d{4}-\d{6}$")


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
    gateway = FakeCheckoutGateway(TEST_WEBHOOK_SECRET)
    with override_container(token_verifier=verifier, payment_gateway=gateway, notifications=notes):
        yield lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


@pytest.fixture
def people(db):
    ids = {
        "client": make_account("user_client", "Grace", "client"),
        "lead": make_account("user_lead", "Ada", "developer"),
        "outsider": make_account("user_outsider", "Edsger", "developer"),
    }
    for n in range(4):
        ids[f"dev{n}"] = make_account(f"user_dev{n}", f"Dev {n}", "developer")
    return ids


def hook(api, payload: bytes):
    return api.post(
        "/api/payments/stripe/webhook/",
        data=payload,
        content_type="application/json",
        HTTP_STRIPE_SIGNATURE=sign(payload),
    )


@pytest.fixture
def project(api, auth, people) -> int:
    """CAD 10,000 over 3 milestones, 20 % deposit released on milestone 1; the deposit paid."""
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
    checkout = api.post(f"/api/projects/{pid}/deposit/checkout/", **auth("user_client")).json()["data"]
    session = f"cs_fake_{checkout['payment_id'].replace('-', '')}"
    assert (
        hook(api, checkout_event(checkout["payment_id"], session_id=session, amount=200_000)).json()["data"][
            "result"
        ]
        == "completed"
    )
    return pid


def payments(api, auth, project, sub="user_client"):
    response = api.get(f"/api/projects/{project}/payments/", **auth(sub))
    assert response.status_code == 200, response.json()
    return response.json()["data"]


def test_a_paid_deposit_has_a_nextnode_receipt_and_stripes_real_fee(api, auth, project):
    page = payments(api, auth, project)
    (deposit,) = page["payments"]
    assert (deposit["kind"], deposit["state"], deposit["release_milestone"]) == ("deposit", "held", 1)
    assert deposit["processing_fee_cents"] == 5_830  # 2.9 % of CAD 2,000 + CAD 0.30
    receipt = deposit["receipt"]
    assert RECEIPT.match(receipt["number"]) and receipt["issued_by"] == "NextNode"
    assert receipt["method_label"] == "Visa ending 4242 (test card)"
    assert (page["holding_is_planned"], page["nextnode_fee_cents"]) == (True, 0)
    assert (page["can_cancel"], page["refund_preview_cents"]) == (True, 194_170)
    # The team sees the schedule and totals, not the client's receipts.
    lead = payments(api, auth, project, "user_lead")
    assert lead["payments"][0]["receipt"] is None and lead["can_cancel"] is False


def test_cancel_refunds_the_deposit_minus_stripes_fee_and_closes_the_project(api, auth, project, notes):
    assert api.post(f"/api/projects/{project}/cancel/", **auth("user_lead")).status_code == 403
    cancelled = api.post(f"/api/projects/{project}/cancel/", **auth("user_client"))
    assert cancelled.status_code == 200, cancelled.json()
    row = PaymentModel.objects.get(project_id=project, type="deposit")
    assert (row.refund_status, row.refund_cents, row.stripe_refund_id.startswith("re_fake_")) == (
        "pending",
        194_170,
        True,
    )
    assert ProjectModel.objects.get(pk=project).status == "Closed"
    assert TeamModel.objects.get(project_id=project).status == "archived"
    chat = ConversationModel.objects.get(subject_kind="project_workspace", subject_id=str(project))
    assert chat.status == "closed"
    assert {n.kind for n in notes.sent} == {"project_cancelled"}
    assert api.post(f"/api/projects/{project}/cancel/", **auth("user_client")).status_code == 409

    # Only Stripe's signed webhook confirms the refund.
    refund = {
        "id": "evt_refund_1",
        "object": "event",
        "type": "refund.updated",
        "data": {
            "object": {
                "id": row.stripe_refund_id,
                "object": "refund",
                "status": "succeeded",
                "amount": 194_170,
                "currency": "cad",
                "metadata": {"payment_id": str(row.id)},
            }
        },
    }
    assert hook(api, json.dumps(refund).encode()).json()["data"]["result"] == "refunded"
    (deposit,) = payments(api, auth, project)["payments"]
    assert (deposit["state"], deposit["refund_cents"], deposit["refunded_at"] is not None) == (
        "refunded",
        194_170,
        True,
    )

    forged = {**refund, "id": "evt_refund_2"}
    forged["data"] = {"object": {**refund["data"]["object"], "id": "re_someone_else"}}
    assert hook(api, json.dumps(forged).encode()).status_code == 400


def test_no_refund_once_the_chosen_milestone_is_approved(api, auth, project):
    board = api.get(f"/api/projects/{project}/milestones/reviews/", **auth("user_lead")).json()["data"]
    m1 = board["milestones"][0]["id"]
    api.post(f"/api/milestones/{m1}/submit/", {"note": "Ready."}, format="json", **auth("user_lead"))
    api.post(f"/api/milestones/{m1}/approve/", {}, format="json", **auth("user_client"))
    page = payments(api, auth, project)
    assert (page["payments"][0]["state"], page["can_cancel"]) == ("released", False)
    assert api.post(f"/api/projects/{project}/cancel/", **auth("user_client")).status_code == 409


def test_the_final_payment_after_final_approval(api, auth, project):
    assert (
        api.post(f"/api/projects/{project}/final-payment/checkout/", **auth("user_client")).status_code == 409
    )
    for _ in range(3):
        board = api.get(f"/api/projects/{project}/milestones/reviews/", **auth("user_lead")).json()["data"]
        current = next(m for m in board["milestones"] if m["status"] == "in_progress")
        api.post(
            f"/api/milestones/{current['id']}/submit/", {"note": "Ready."}, format="json", **auth("user_lead")
        )
        api.post(f"/api/milestones/{current['id']}/approve/", {}, format="json", **auth("user_client"))
    assert api.post(f"/api/projects/{project}/final-approval/", **auth("user_client")).status_code == 200

    due = payments(api, auth, project)
    assert [(p["kind"], p["state"], p["amount_cents"]) for p in due["payments"]] == [
        ("deposit", "released", 200_000),
        ("final", "due", 800_000),
    ]
    assert due["can_pay_final"] is True
    assert (
        api.post(f"/api/projects/{project}/final-payment/checkout/", **auth("user_lead")).status_code == 403
    )
    checkout = api.post(f"/api/projects/{project}/final-payment/checkout/", **auth("user_client")).json()[
        "data"
    ]
    assert checkout["amount_cents"] == 800_000
    session = f"cs_fake_{checkout['payment_id'].replace('-', '')}"
    paid = hook(
        api, checkout_event(checkout["payment_id"], event_id="evt_final", session_id=session, amount=800_000)
    )
    assert paid.json()["data"]["result"] == "completed"
    assert ProjectModel.objects.get(pk=project).status == "Archived"  # unchanged by the payment

    done = payments(api, auth, project)
    deposit, final = done["payments"]
    assert final["state"] == "released" and RECEIPT.match(final["receipt"]["number"])
    assert final["receipt"]["number"] > deposit["receipt"]["number"]  # in order
    assert final["receipt"]["description"] == "Final payment: Booking app"
    assert (done["paid_cents"], done["due_cents"], done["can_pay_final"]) == (1_000_000, 0, False)
    assert (
        api.post(f"/api/projects/{project}/final-payment/checkout/", **auth("user_client")).status_code == 409
    )


def test_outsiders_see_nothing(api, auth, project):
    assert api.get(f"/api/projects/{project}/payments/", **auth("user_outsider")).status_code == 404
    assert api.post(f"/api/projects/{project}/cancel/", **auth("user_outsider")).status_code == 404


# --- the real Stripe adapter (no network) ---------------------------------------------------------


def test_the_stripe_adapter_reads_refund_events_and_charge_details():
    from types import SimpleNamespace as NS
    from uuid import uuid4

    from nextnode.infrastructure.payments.stripe_gateway import StripeGateway, parse_signed_event

    refund = {
        "id": "evt_r",
        "type": "refund.updated",
        "data": {
            "object": {
                "id": "re_1",
                "status": "succeeded",
                "amount": 900,
                "currency": "cad",
                "metadata": {"payment_id": "p-1"},
            }
        },
    }
    body = json.dumps(refund).encode()
    event = parse_signed_event(body, sign(body), TEST_WEBHOOK_SECRET)
    assert (event.refund_id, event.refund_status, event.payment_id, event.amount_cents) == (
        "re_1",
        "succeeded",
        "p-1",
        900,
    )

    charge = NS(
        id="ch_1",
        livemode=False,
        balance_transaction=NS(fee=5_830),
        payment_method_details=NS(card=NS(brand="visa", last4="4242")),
    )
    calls = {}

    class Sessions:
        def retrieve(self, session_id, params=None):
            calls["expand"] = params["expand"]
            return NS(payment_intent=NS(latest_charge=charge))

    class Refunds:
        def create(self, params, options):
            calls["refund"] = (params["charge"], params["amount"], options["idempotency_key"])
            return NS(id="re_2")

    client = NS(v1=NS(checkout=NS(sessions=Sessions()), refunds=Refunds()))
    gateway = StripeGateway("sk_test_unused", TEST_WEBHOOK_SECRET, client=client)
    details = gateway.charge_details("cs_1", 200_000)
    assert (details.charge_id, details.fee_cents, details.method_label) == (
        "ch_1",
        5_830,
        "Visa ending 4242 (test card)",
    )
    assert calls["expand"] == ["payment_intent.latest_charge.balance_transaction"]
    pid = uuid4()
    assert gateway.refund(pid, "ch_1", 194_170) == "re_2"
    assert calls["refund"] == ("ch_1", 194_170, f"deposit-refund-{pid}")
