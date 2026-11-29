"""A8 (#182): ratings and Team Lead references, end to end with real
PostgreSQL, on a client project whose milestones are all approved."""

from datetime import timedelta

import pytest

from nextnode.domain.errors import ValidationError
from nextnode.domain.ratings import Rating, RatingKind, Target
from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.payments.stripe_gateway import StripeGateway
from nextnode.infrastructure.persistence.models import PaymentModel
from nextnode.infrastructure.persistence.rating_models import RatingModel
from tests.conversation_fakes import make_account
from tests.stripe_helpers import TEST_WEBHOOK_SECRET, checkout_event, sign
from tests.test_start_gate_api import START, close, make_project, send

# --- the rule ----------------------------------------------------------------------------------------


@pytest.mark.parametrize("stars", [0, 6])
def test_one_to_five_stars(stars):
    with pytest.raises(ValidationError) as caught:
        Rating.create(1, 2, "client", Target("lead", RatingKind.LEAD, 3), stars, "", None)
    assert list(caught.value.fields) == ["ratings.lead.stars"]


def test_comments_are_tidied_and_capped():
    made = Rating.create(1, 2, "lead", Target("member-4", RatingKind.MEMBER, 4), 5, "  Great work. ", None)
    assert made.comment == "Great work."
    with pytest.raises(ValidationError):
        Rating.create(1, 2, "lead", Target("member-4", RatingKind.MEMBER, 4), 5, "x" * 601, None)


# --- end to end ------------------------------------------------------------------------------------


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
        "outsider": make_account("user_outsider", "Edsger", "developer"),
    }
    for n in range(4):
        ids[f"dev{n}"] = make_account(f"user_dev{n}", f"Dev {n}", "developer")
    return ids


@pytest.fixture
def project(api, auth, people) -> int:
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


def finish(api, auth, project) -> None:
    for _ in range(3):
        board = api.get(f"/api/projects/{project}/milestones/reviews/", **auth("user_lead")).json()["data"]
        current = next(m for m in board["milestones"] if m["status"] == "in_progress")
        api.post(
            f"/api/milestones/{current['id']}/submit/", {"note": "Ready."}, format="json", **auth("user_lead")
        )
        api.post(f"/api/milestones/{current['id']}/approve/", {}, format="json", **auth("user_client"))


def page(api, auth, project, sub):
    return api.get(f"/api/projects/{project}/ratings/", **auth(sub))


def rate(api, auth, project, sub, ratings):
    return api.post(f"/api/projects/{project}/ratings/", {"ratings": ratings}, format="json", **auth(sub))


CLIENT_RATINGS = [{"key": "lead", "stars": 5}, {"key": "team", "stars": 4}]


@pytest.mark.django_db
def test_ratings_open_on_completion_and_are_sent_once(api, auth, project, people):
    early = page(api, auth, project, "user_client").json()["data"]
    assert (early["open"], early["can_rate"]) == (False, False)
    assert rate(api, auth, project, "user_client", CLIENT_RATINGS).status_code == 409

    finish(api, auth, project)
    client = page(api, auth, project, "user_client").json()["data"]
    assert [(t["key"], t["name"]) for t in client["targets"]] == [("lead", "Ada"), ("team", "The team")]
    assert client["can_rate"] is True
    member = page(api, auth, project, "user_dev0").json()["data"]
    assert (member["targets"], member["rated_by"]) == ([], ["the client", "the Team Lead"])

    assert rate(api, auth, project, "user_client", CLIENT_RATINGS[:1]).status_code == 400  # rate everyone
    sent = rate(api, auth, project, "user_client", CLIENT_RATINGS)
    assert sent.status_code == 201, sent.json()
    assert sent.json()["data"]["can_rate"] is False
    assert len(sent.json()["data"]["sent"]) == 2
    again = rate(api, auth, project, "user_client", CLIENT_RATINGS)
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "RATING_SENT"

    lead = page(api, auth, project, "user_lead").json()["data"]
    keys = [t["key"] for t in lead["targets"]]
    assert keys == [f"member-{people[f'dev{n}']}" for n in range(4)]
    body = [{"key": k, "stars": 4, "comment": ""} for k in keys]
    body[0] = {"key": keys[0], "stars": 5, "comment": "Reliable and quick to help others."}
    assert rate(api, auth, project, "user_lead", body).status_code == 201
    assert RatingModel.objects.filter(project_id=project).count() == 6

    # The client's team rating counts for each member; averages stay apart per rater type.
    dev0 = api.get(f"/api/developers/{people['dev0']}/ratings/", **auth("user_outsider")).json()["data"]
    assert dev0 == {
        "account_id": people["dev0"],
        "from_clients": {"average": 4.0, "count": 1},
        "from_leads": {"average": 5.0, "count": 1},
    }
    ada = api.get(f"/api/developers/{people['lead']}/ratings/", **auth("user_outsider")).json()["data"]
    assert ada["from_clients"] == {"average": 5.0, "count": 1}
    refs = api.get(f"/api/developers/{people['dev0']}/references/", **auth("user_outsider")).json()["data"]
    assert [(r["lead_name"], r["project_title"], r["body"]) for r in refs] == [
        ("Ada", "Booking app", "Reliable and quick to help others.")
    ]
    assert (
        api.get(f"/api/developers/{people['dev1']}/references/", **auth("user_outsider")).json()["data"] == []
    )


@pytest.mark.django_db
def test_who_can_rate(api, auth, project):
    finish(api, auth, project)
    assert rate(api, auth, project, "user_dev0", CLIENT_RATINGS).status_code == 403
    assert page(api, auth, project, "user_outsider").status_code == 404
    assert api.get(f"/api/projects/{project}/ratings/").status_code == 401
    extra = [*CLIENT_RATINGS, {"key": "member-1", "stars": 3}]
    unknown = rate(api, auth, project, "user_client", extra)
    assert unknown.status_code == 400
    assert "ratings.member-1" in unknown.json()["error"]["fields"]
