"""NN-53 (#194): meeting links, the updates feed and the confidential switch.
The rules without a database, then the API with real PostgreSQL."""

from datetime import UTC, datetime, timedelta

import pytest

from nextnode.domain.errors import ValidationError
from nextnode.domain.projects.workspace import MeetingSchedule, ProjectUpdate, VideoLink
from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.payments.stripe_gateway import StripeGateway
from nextnode.infrastructure.persistence.models import PaymentModel, ProjectModel
from tests.conversation_fakes import make_account
from tests.stripe_helpers import TEST_WEBHOOK_SECRET, checkout_event, sign
from tests.test_start_gate_api import START, close, make_project, send

AT = datetime(2026, 12, 1, 15, 0, tzinfo=UTC)

# --- the rules ---------------------------------------------------------------------------------------


def test_a_weekly_meeting_needs_days_and_a_24_hour_time():
    weekly = MeetingSchedule.create("weekly", None, ["thu", "mon"], "10:00")
    assert (weekly.days, weekly.time) == (("mon", "thu"), "10:00")  # week order
    for days, time, field in (
        ([], "10:00", "schedule.days"),
        (["mon"], "25:00", "schedule.time"),
        (["funday"], "09:00", "schedule.days"),
    ):
        with pytest.raises(ValidationError) as caught:
            MeetingSchedule.create("weekly", None, days, time)
        assert list(caught.value.fields) == [field]
    with pytest.raises(ValidationError):
        MeetingSchedule.create("once", None, None, None)


@pytest.mark.parametrize("url", ["http://zoom.us/j/1", "zoom.us/j/1", "javascript:alert(1)"])
def test_meeting_links_are_full_https_links(url):
    with pytest.raises(ValidationError) as caught:
        VideoLink.create(1, "Weekly check-in", url, MeetingSchedule("once", starts_at=AT), 2, AT)
    assert list(caught.value.fields) == ["url"]


def test_an_update_needs_words_and_a_limit():
    with pytest.raises(ValidationError):
        ProjectUpdate.create(1, 2, "lead", "   ", None, AT)
    with pytest.raises(ValidationError):
        ProjectUpdate.create(1, 2, "lead", "x" * 1001, None, AT)


# --- the API -------------------------------------------------------------------------------------------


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
def project(people) -> int:
    return make_project(people)


def meet(api, auth, project, sub, **body):
    payload = {
        "title": "Check-in",
        "url": "https://meet.google.com/abc-defg-hij",
        "kind": "weekly",
        "days": ["mon"],
        "time": "10:00",
        **body,
    }
    return api.post(f"/api/projects/{project}/meetings/", payload, format="json", **auth(sub))


@pytest.mark.django_db
def test_the_client_and_lead_manage_meetings_and_the_team_reads_them(api, auth, project):
    once = meet(
        api,
        auth,
        project,
        "user_client",
        title="Kick-off",
        kind="once",
        starts_at=(AT + timedelta(days=3)).isoformat(),
    )
    assert once.status_code == 201, once.json()
    assert meet(api, auth, project, "user_lead").status_code == 201
    assert meet(api, auth, project, "user_dev0").status_code == 403
    assert meet(api, auth, project, "user_outsider").status_code == 404
    assert meet(api, auth, project, "user_lead", url="http://insecure.example.com").status_code == 400

    seen = api.get(f"/api/projects/{project}/meetings/", **auth("user_dev0")).json()["data"]
    assert seen["can_manage"] is False
    assert [(m["title"], m["schedule"]["kind"], m["added_by"]["display_name"]) for m in seen["results"]] == [
        ("Kick-off", "once", "Grace"),
        ("Check-in", "weekly", "Ada"),
    ]
    assert seen["results"][1]["schedule"] == {"kind": "weekly", "days": ["mon"], "time": "10:00"}

    first = seen["results"][0]["id"]
    assert api.delete(f"/api/projects/{project}/meetings/{first}/", **auth("user_dev0")).status_code == 403
    left = api.delete(f"/api/projects/{project}/meetings/{first}/", **auth("user_lead")).json()["data"]
    assert [m["title"] for m in left["results"]] == ["Check-in"]
    assert api.delete(f"/api/projects/{project}/meetings/{first}/", **auth("user_lead")).status_code == 404


@pytest.mark.django_db
def test_everyone_on_the_project_posts_updates_grouped_by_milestone(api, auth, project, people):
    first = api.post(
        f"/api/projects/{project}/updates/",
        {"body": "Designs are underway."},
        format="json",
        **auth("user_dev0"),
    )
    assert first.status_code == 201, first.json()
    post = first.json()["data"][0]
    assert (post["author"]["role"], post["milestone_sequence"]) == ("member", None)  # before work started
    assert (
        api.post(
            f"/api/projects/{project}/updates/", {"body": "Hi"}, format="json", **auth("user_outsider")
        ).status_code
        == 404
    )

    # Started: posts belong to the milestone in progress, and the dashboard shows the latest.
    close(api, auth, project)
    rows = [
        {"title": f"M{n}", "amount_cents": a, "due_date": (START + timedelta(days=20 * n)).isoformat()}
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
    feed = api.post(
        f"/api/projects/{project}/updates/",
        {"body": "Milestone 1 is on staging."},
        format="json",
        **auth("user_client"),
    ).json()["data"]
    assert [(p["author"]["role"], p["milestone_sequence"]) for p in feed] == [("client", 1), ("member", None)]

    dash = api.get("/api/dashboard/", **auth("user_dev0")).json()["data"]["projects"][0]
    assert dash["latest_update"]["body"] == "Milestone 1 is on staging."


@pytest.mark.django_db
def test_only_the_owner_switches_confidential(api, auth, project):
    assert (
        api.put(
            f"/api/projects/{project}/confidential/",
            {"confidential": True},
            format="json",
            **auth("user_lead"),
        ).status_code
        == 403
    )
    saved = api.put(
        f"/api/projects/{project}/confidential/", {"confidential": True}, format="json", **auth("user_client")
    )
    assert saved.json()["data"] == {"project_id": project, "confidential": True}
    assert ProjectModel.objects.get(pk=project).confidential is True
    assert api.get(f"/api/projects/{project}/", **auth("user_client")).json()["data"]["confidential"] is True
