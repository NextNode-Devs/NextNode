"""NN-45 (#188): a handed-over project enters the start gate. The rules alone,
then the whole path over REST with real PostgreSQL: handover accepted (NN-43),
the client edits the brief and uploads a document, the Lead sends an offer with
milestones (A1), the client accepts, and Stripe's signed webhook starts it with
the same team."""

from dataclasses import replace
from datetime import date, timedelta

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from nextnode.application.conversations.workspace import TeamWorkspaceChats
from nextnode.application.projects.ports import ProjectRecord
from nextnode.domain.projects import Project, ProjectDetails, ProjectKind, ProjectStatus, Team, TeamStatus
from nextnode.domain.start_gate import roster_closed
from nextnode.infrastructure.container import get_container, override_container
from nextnode.infrastructure.payments.stripe_gateway import StripeGateway
from nextnode.infrastructure.persistence.models import (
    ConversationModel,
    PaymentModel,
    ProjectModel,
    TeamModel,
)
from nextnode.infrastructure.storage.local import LocalPrivateStorage
from tests.conversation_fakes import make_account
from tests.stripe_helpers import TEST_WEBHOOK_SECRET, checkout_event, sign

START = date.today() + timedelta(days=7)
DELIVERY = START + timedelta(days=90)
PDF = b"%PDF-1.7\n% a requirement document\n"
LEAD, CLIENT = 1, 9


def _pair(kind: ProjectKind, status: ProjectStatus, team_status: TeamStatus) -> tuple[Project, Team]:
    budget = 200_000 if kind is ProjectKind.CLIENT else None
    details = ProjectDetails("Habit tracker", "A small habit tracker.", (), date(2027, 1, 1), budget)
    project = Project(7, kind, CLIENT if kind is ProjectKind.CLIENT else LEAD, status, details)
    return project, replace(Team.for_new_project(LEAD), id=3, project_id=7, status=team_status)


# --- the rules ------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("kind", "status", "team_status", "closed"),
    [
        (ProjectKind.CLIENT, ProjectStatus.POSTED, TeamStatus.LOCKED, True),
        (ProjectKind.CLIENT, ProjectStatus.POSTED, TeamStatus.OPEN, False),
        # A developer project that had started, then was handed over: its team stays Active.
        (ProjectKind.CLIENT, ProjectStatus.POSTED, TeamStatus.ACTIVE, True),
        (ProjectKind.CLIENT, ProjectStatus.OFFER_SENT, TeamStatus.ACTIVE, True),
        (ProjectKind.CLIENT, ProjectStatus.ASSIGNED, TeamStatus.ACTIVE, True),
        (ProjectKind.CLIENT, ProjectStatus.IN_PROGRESS, TeamStatus.ACTIVE, False),  # already started
        (ProjectKind.DEVELOPER, ProjectStatus.POSTED, TeamStatus.ACTIVE, False),  # ideas have no offer
    ],
)
def test_the_roster_is_closed_when_locked_or_handed_over_with_an_active_team(
    kind, status, team_status, closed
):
    assert roster_closed(*_pair(kind, status, team_status)) is closed


def test_a_hired_lead_locks_the_brief_but_a_handed_over_lead_does_not():
    project, team = _pair(ProjectKind.CLIENT, ProjectStatus.POSTED, TeamStatus.OPEN)
    hired = ProjectRecord(project, team, "Grace", "Ada")
    assert hired.brief_locked_by_lead
    assert not replace(hired, handed_over=True).brief_locked_by_lead
    assert not replace(hired, team=replace(team, lead_account_id=None)).brief_locked_by_lead
    idea, idea_team = _pair(ProjectKind.DEVELOPER, ProjectStatus.POSTED, TeamStatus.OPEN)
    assert not ProjectRecord(idea, idea_team, "Ada", "Ada").brief_locked_by_lead


# --- end to end ------------------------------------------------------------------------------------------


@pytest.fixture(autouse=True)
def container(verifier, tmp_path):
    gateway = StripeGateway("sk_test_unused", TEST_WEBHOOK_SECRET)
    with override_container(
        token_verifier=verifier, payment_gateway=gateway, file_storage=LocalPrivateStorage(tmp_path)
    ):
        yield


@pytest.fixture
def auth(make_token):
    return lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


@pytest.fixture
def people(db):
    ids = {
        "client": make_account("user_client", "Grace", "client"),
        "other": make_account("user_other", "Barbara", "client"),
        "lead": make_account("user_lead", "Ada", "developer"),
        "stranger": make_account("user_stranger", "Edsger", "developer"),
    }
    for n in range(4):
        ids[f"dev{n}"] = make_account(f"user_dev{n}", f"Dev {n}", "developer")
    return ids


def make_idea(people, *, started: bool, members: int = 4) -> int:
    """A developer project with a team of five; ``started`` means already InProgress with an Active team."""
    details = ProjectDetails(
        "Habit tracker", "A small open-source habit tracker.", (), date(2027, 6, 1), None
    )
    repo = get_container().projects
    record = repo.add(
        Project.publish(ProjectKind.DEVELOPER, people["lead"], details), Team.for_new_project(people["lead"])
    )
    team = replace(
        record.team, team_size=5, member_account_ids=tuple(people[f"dev{n}"] for n in range(members))
    )
    if started:
        repo.save(record.project.start())
        team = replace(team, status=TeamStatus.ACTIVE)
        c = get_container()
        TeamWorkspaceChats(c.open_conversation, c.conversations).open_for_team(
            record.project.id, list(team.participant_ids)
        )
    repo.save_team(team)
    assert record.project.id is not None
    return record.project.id


def hand_over(api, auth, pid: int, price_cents: int = 300_000) -> None:
    sent = api.post(
        f"/api/projects/{pid}/interest/",
        {"developer_account_id": get_container().projects.get(pid).team.lead_account_id, "message": "Mine?"},
        format="json",
        **auth("user_client"),
    ).json()["data"]
    api.post(f"/api/interest/{sent['id']}/accept/", **auth("user_lead"))
    body = {"interest_id": sent["id"], "price_cents": price_cents}
    offered = api.post(f"/api/projects/{pid}/handover/", body, format="json", **auth("user_lead"))
    handover_id = offered.json()["data"]["handover"]["id"]
    accepted = api.post(f"/api/handovers/{handover_id}/accept/", **auth("user_client"))
    assert accepted.json()["data"]["handover"]["status"] == "accepted"


BRIEF = {
    "title": "Gym habit tracker",
    "description": "The habit tracker, branded for our gym, with member check-ins.",
    "tech_stack": ["React", "Django"],
    "target_delivery_date": "2027-06-01",
    "proposed_budget_cents": 300_000,
}


def milestones() -> list[dict]:
    return [
        {
            "title": f"Milestone {n + 1}",
            "description": "Work for this stage.",
            "amount_cents": amount,
            "due_date": (START + timedelta(days=20 * (n + 1))).isoformat(),
        }
        for n, amount in enumerate((300_000, 400_000, 300_000))
    ]


def offer_body() -> dict:
    return {
        "summary": "Three milestones: check-ins, branding and the admin area.",
        "total_cents": 1_000_000,
        "start_date": START.isoformat(),
        "delivery_date": DELIVERY.isoformat(),
        "milestones": milestones(),
        "deposit_percent": 30,
    }


def gate(api, auth, pid, sub="user_lead"):
    return api.get(f"/api/projects/{pid}/start/", **auth(sub)).json()["data"]


def project_of(api, auth, pid, sub="user_client"):
    return api.get(f"/api/projects/{pid}/", **auth(sub)).json()["data"]


@pytest.mark.django_db
def test_a_started_project_handed_over_goes_through_the_offer_and_deposit_with_its_team(api, auth, people):
    pid = make_idea(people, started=True)
    workspace = ConversationModel.objects.get(subject_kind="project_workspace", subject_id=str(pid))
    hand_over(api, auth, pid)
    assert (ProjectModel.objects.get(pk=pid).status, TeamModel.objects.get(project_id=pid).status) == (
        "Posted",
        "active",
    )

    # The new client edits the brief and uploads a document; nobody else can.
    assert project_of(api, auth, pid)["viewer"]["can_edit"] is True
    url = f"/api/projects/{pid}/"
    assert api.patch(url, data=BRIEF, format="json", **auth("user_lead")).status_code == 403
    assert api.patch(url, data=BRIEF, format="json", **auth("user_other")).status_code == 403
    edited = api.patch(url, data=BRIEF, format="json", **auth("user_client"))
    assert edited.status_code == 200, edited.json()
    assert edited.json()["data"]["title"] == "Gym habit tracker"
    file = SimpleUploadedFile("brief.pdf", PDF, content_type="application/pdf")
    uploaded = api.post(
        f"/api/projects/{pid}/documents/", {"file": file}, format="multipart", **auth("user_client")
    )
    assert uploaded.status_code == 201, uploaded.json()
    listed = api.get(f"/api/projects/{pid}/documents/", **auth("user_lead")).json()["data"]
    assert [d["filename"] for d in listed] == ["brief.pdf"]

    # The Lead is the one who acts next, and sends an offer with milestones (A1).
    status = gate(api, auth, pid)
    assert (status["next_actor"], status["actions"]) == ("lead", ["send_offer"])
    assert gate(api, auth, pid, "user_client")["actions"] == []
    by_member = api.post(f"/api/projects/{pid}/offers/", offer_body(), format="json", **auth("user_dev0"))
    assert by_member.status_code == 403
    sent = api.post(f"/api/projects/{pid}/offers/", offer_body(), format="json", **auth("user_lead"))
    assert sent.status_code == 201, sent.json()
    offer = sent.json()["data"]["offers"][0]
    assert offer["milestone_plan"]["deposit_percent"] == 30

    # The brief locks once the offer is out.
    assert project_of(api, auth, pid)["viewer"]["can_edit"] is False
    assert api.patch(url, data=BRIEF, format="json", **auth("user_client")).status_code == 409

    # The client accepts, choosing milestone 1 to release the (planned) deposit holding.
    accepted = api.post(
        f"/api/offers/{offer['id']}/accept/",
        {"deposit_release_milestone": 1},
        format="json",
        **auth("user_client"),
    )
    assert accepted.status_code == 200, accepted.json()
    assert gate(api, auth, pid, "user_client")["actions"] == ["pay_deposit"]

    # Stripe's signed webhook starts it; the team and its workspace chat are the same ones.
    payment = PaymentModel.objects.create(
        project_id=pid,
        offer_version_id=offer["id"],
        type="deposit",
        amount_cents=offer["deposit_cents"],
        currency="cad",
        checkout_session_id="cs_test_nn45",
    )
    payload = checkout_event(str(payment.id), session_id="cs_test_nn45", amount=offer["deposit_cents"])
    webhook = api.post(
        "/api/payments/stripe/webhook/",
        data=payload,
        content_type="application/json",
        HTTP_STRIPE_SIGNATURE=sign(payload),
    )
    assert webhook.json()["data"]["result"] == "completed"
    assert ProjectModel.objects.get(pk=pid).status == "InProgress"
    assert TeamModel.objects.get(project_id=pid).status == "active"
    after = gate(api, auth, pid, "user_dev0")
    assert (after["started"], after["workspace_conversation_id"]) == (True, str(workspace.id))
    participants = set(workspace.participants.values_list("account_id", flat=True))
    assert participants == {people["lead"], *(people[f"dev{n}"] for n in range(4))}


@pytest.mark.django_db
def test_a_recruiting_project_handed_over_fills_its_team_and_closes_the_proposal_first(api, auth, people):
    pid = make_idea(people, started=False, members=3)
    hand_over(api, auth, pid)
    status = gate(api, auth, pid)
    assert (status["next_actor"], status["actions"]) == ("lead", [])
    assert "4 of 5 people" in status["next_step"]
    early = api.post(f"/api/projects/{pid}/offers/", offer_body(), format="json", **auth("user_lead"))
    assert early.status_code == 409

    repo = get_container().projects
    record = repo.get(pid)
    repo.save_team(replace(record.team, member_account_ids=(*record.team.member_account_ids, people["dev3"])))
    assert gate(api, auth, pid)["actions"] == ["close_proposal"]
    api.post(f"/api/projects/{pid}/close-proposal/", **auth("user_lead"))
    sent = api.post(f"/api/projects/{pid}/offers/", offer_body(), format="json", **auth("user_lead"))
    assert sent.status_code == 201, sent.json()


@pytest.mark.django_db
def test_a_brief_whose_lead_was_hired_stays_locked(api, auth, people):
    """Phase 1 (#3) is unchanged: a Lead who applied to the brief locks it."""
    details = ProjectDetails("Booking app", "A booking app for a yoga studio.", (), date(2027, 6, 1), 200_000)
    record = get_container().projects.add(
        Project.publish(ProjectKind.CLIENT, people["client"], details), Team.for_new_project(people["lead"])
    )
    pid = record.project.id
    assert project_of(api, auth, pid)["viewer"]["can_edit"] is False
    assert (
        api.patch(f"/api/projects/{pid}/", data=BRIEF, format="json", **auth("user_client")).status_code
        == 409
    )
