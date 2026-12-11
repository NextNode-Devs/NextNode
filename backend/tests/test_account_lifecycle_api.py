"""Deactivate, activate and delete an account (NN-48, #191) over REST with real
PostgreSQL. Clerk is replaced by a fake that records the deleted users."""

from uuid import UUID, uuid4

import pytest
from rest_framework.test import APIClient

from nextnode.application.accounts.lifecycle_ports import IdentityUnavailableError
from nextnode.application.ports import Actor
from nextnode.domain.conversations import Subject, SubjectKind
from nextnode.domain.errors import ForbiddenError
from nextnode.domain.projects import ProjectKind
from nextnode.infrastructure.container import get_container, override_container
from nextnode.infrastructure.persistence.models import (
    AccountModel,
    ConversationModel,
    DeveloperProfileModel,
    MessageModel,
    PortfolioProjectModel,
    TeamCandidacyModel,
    TeamMembershipModel,
)
from nextnode.infrastructure.persistence.notification_models import NotificationModel
from nextnode.infrastructure.persistence.portfolio_experience_models import PortfolioExperienceModel
from nextnode.infrastructure.persistence.stewardship_models import ActivityCheckModel
from tests.test_stewardship_api import make_project


class FakeClerk:
    def __init__(self, fail: bool = False) -> None:
        self.deleted: list[str] = []
        self.fail = fail

    def delete_user(self, clerk_user_id: str) -> None:
        if self.fail:
            raise IdentityUnavailableError("Clerk is down.")
        self.deleted.append(clerk_user_id)


@pytest.fixture
def clerk() -> FakeClerk:
    return FakeClerk()


@pytest.fixture(autouse=True)
def container(verifier, clerk):
    with override_container(token_verifier=verifier, identity_provider=clerk):
        yield


@pytest.fixture
def auth(make_token):
    return lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


@pytest.fixture
def api() -> APIClient:
    return APIClient()


@pytest.fixture
def people(db):
    from tests.test_stewardship_api import make_account

    ids = {
        "lead": make_account("user_lead", "Ada", "developer"),
        "client": make_account("user_c", "Grace", "client"),
    }
    for n in range(3):
        ids[f"dev{n}"] = make_account(f"user_dev{n}", f"Dev {n}", "developer")
    ids["stranger"] = make_account("user_stranger", "Linus", "developer")
    return ids


def status_of(account_id: int) -> str:
    return AccountModel.objects.get(pk=account_id).status


def one_to_one(a: int, b: int) -> UUID:
    view = get_container().open_conversation.execute(
        Subject(SubjectKind.TEAM_CANDIDACY, str(uuid4())), [a, b]
    )
    return UUID(view.id)


def write(sub: str, account_id: int, conversation_id: UUID, body: str = "Hello"):
    return get_container().post_message.execute(
        Actor(sub, None, account_id=account_id), conversation_id, body
    )


# --- deactivate and activate ----------------------------------------------------------------------


@pytest.mark.django_db
def test_deactivating_locks_the_api_until_the_account_is_activated(api, auth, people):
    preview = api.get("/api/me/account/", **auth("user_stranger")).json()["data"]
    assert (preview["can_deactivate"], preview["role"]) == (True, "developer")
    response = api.post("/api/me/account/deactivate/", **auth("user_stranger"))
    assert response.status_code == 200
    assert response.json()["data"]["status"] == "inactive"

    refused = api.get("/api/projects/", **auth("user_stranger"))
    assert refused.status_code == 403
    assert refused.json()["error"]["details"]["reason"] == "account_inactive"
    me = api.get("/api/me/", **auth("user_stranger")).json()["data"]
    assert me["account"]["status"] == "inactive"  # the app offers to activate

    assert api.post("/api/me/account/activate/", **auth("user_stranger")).status_code == 200
    assert status_of(people["stranger"]) == "active"
    assert api.get("/api/projects/", **auth("user_stranger")).status_code == 200


@pytest.mark.django_db
def test_signed_out_callers_still_get_401(api):
    assert api.get("/api/me/account/").status_code == 401
    assert api.post("/api/me/account/activate/").status_code == 401


@pytest.mark.django_db
def test_activating_an_active_account_or_deactivating_twice_is_refused(api, auth, people):
    assert api.post("/api/me/account/activate/", **auth("user_stranger")).status_code == 409
    api.post("/api/me/account/deactivate/", **auth("user_stranger"))
    assert api.post("/api/me/account/deactivate/", **auth("user_stranger")).status_code == 403  # locked


@pytest.mark.django_db
def test_a_deactivated_developers_portfolio_is_closed_to_others(api, auth, people):
    api.post("/api/me/account/deactivate/", **auth("user_stranger"))
    response = api.get(f"/api/developers/{people['stranger']}/", **auth("user_dev0"))
    assert response.status_code == 403
    assert response.json()["error"]["details"]["reason"] == "account_inactive"
    listed = api.get("/api/developers/", **auth("user_dev0")).json()["data"]
    assert people["stranger"] not in {d["account_id"] for d in listed["results"]}


@pytest.mark.django_db
def test_an_unfinished_client_project_blocks_both_for_everyone_on_it(api, auth, people):
    make_project(people, ProjectKind.CLIENT, start=False)  # Grace's, Ada leads, three members
    for sub in ("user_c", "user_lead", "user_dev0"):
        preview = api.get("/api/me/account/", **auth(sub)).json()["data"]
        assert preview["can_deactivate"] is False and preview["can_delete"] is False
        assert preview["blocked_by"][0]["title"] == "Habit tracker"
        for call, path in ((api.post, "/api/me/account/deactivate/"), (api.delete, "/api/me/account/")):
            response = call(path, **auth(sub))
            assert response.status_code == 409
            assert "Habit tracker" in response.json()["error"]["message"]
    assert status_of(people["client"]) == "active"


@pytest.mark.django_db
def test_a_developer_project_lead_who_deactivates_starts_the_activity_check(api, auth, people):
    pid = make_project(people)  # Ada leads a developer project with three members
    preview = api.get("/api/me/account/", **auth("user_lead")).json()["data"]
    assert [p["project_id"] for p in preview["led_developer_projects"]] == [pid]

    api.post("/api/me/account/deactivate/", **auth("user_lead"))
    check = ActivityCheckModel.objects.get(project_id=pid)
    assert check.status == "pending"
    told = set(NotificationModel.objects.filter(kind="activity_check").values_list("recipient_id", flat=True))
    assert told == {people["dev0"], people["dev1"], people["dev2"]}

    roster = api.get(f"/api/projects/{pid}/team/", **auth("user_dev0")).json()["data"]["members"]
    assert {m["account_id"]: m["account_status"] for m in roster}[people["lead"]] == "inactive"
    # The team still sees its project; others don't.
    assert api.get(f"/api/projects/{pid}/", **auth("user_dev0")).status_code == 200
    hidden = api.get(f"/api/projects/{pid}/", **auth("user_stranger"))
    assert hidden.status_code == 403 and hidden.json()["error"]["details"]["reason"] == "account_inactive"


@pytest.mark.django_db
def test_one_to_one_chats_go_read_only_but_the_team_chat_stays_open(api, auth, people):
    pid = make_project(people)
    chat = one_to_one(people["stranger"], people["dev0"])
    api.post("/api/me/account/deactivate/", **auth("user_dev0"))

    with pytest.raises(ForbiddenError) as refused:
        write("user_stranger", people["stranger"], chat)
    assert refused.value.details == {"reason": "account_inactive"}
    with pytest.raises(ForbiddenError):  # nobody new for a deactivated person
        one_to_one(people["stranger"], people["dev0"])

    workspace = ConversationModel.objects.get(subject_kind="project_workspace", subject_id=str(pid))
    write("user_dev1", people["dev1"], workspace.id)  # the team keeps talking
    detail = api.get(f"/api/conversations/{chat}/", **auth("user_stranger")).json()["data"]
    assert {p["account_id"]: p["account_status"] for p in detail["participants"]}[
        people["dev0"]
    ] == "inactive"

    api.post("/api/me/account/activate/", **auth("user_dev0"))
    write("user_stranger", people["stranger"], chat)  # open again


# --- delete ---------------------------------------------------------------------------------------


@pytest.mark.django_db
def test_deleting_removes_the_profile_keeps_records_and_deletes_the_clerk_user(api, auth, people, clerk):
    pid = make_project(people)
    dev = DeveloperProfileModel.objects.get(account_id=people["dev0"])
    PortfolioProjectModel.objects.create(
        developer=dev, position=0, title="Engine", repository_url="https://x.io"
    )
    PortfolioExperienceModel.objects.create(developer=dev, position=0, kind="work", title="Developer")
    AccountModel.objects.filter(pk=people["dev0"]).update(avatar_url="https://img.clerk.com/x")
    dev.location, dev.linkedin_url, dev.website_url = "Toronto", "https://linkedin.com/in/x", "https://x.io"
    dev.save()
    chat = one_to_one(people["stranger"], people["dev0"])
    write("user_dev0", people["dev0"], chat, "My last words")
    other = make_project({**people, "lead": people["stranger"]}, start=False)
    pending = TeamCandidacyModel.objects.create(
        project_id=other, lead_id=people["stranger"], developer_id=people["dev0"], kind="invitation"
    )
    invite_chat = get_container().open_conversation.execute(
        Subject(SubjectKind.TEAM_CANDIDACY, str(pending.id)), [people["stranger"], people["dev0"]]
    )

    response = api.delete("/api/me/account/", **auth("user_dev0"))
    assert response.status_code == 200
    assert clerk.deleted == ["user_dev0"]

    account = AccountModel.objects.get(pk=people["dev0"])
    assert (account.status, account.display_name, account.avatar_url) == ("deleted", "NextNode User", "")
    dev.refresh_from_db()
    assert dev.headline == "" and not PortfolioProjectModel.objects.filter(developer=dev).exists()
    assert (dev.location, dev.linkedin_url, dev.website_url) == ("", "", "")
    assert not PortfolioExperienceModel.objects.filter(developer=dev).exists()
    assert MessageModel.objects.filter(author_id=people["dev0"]).count() == 1  # kept
    seat = TeamMembershipModel.objects.get(team__project_id=pid, account_id=people["dev0"])
    assert seat.status == "left"  # a spot opens
    pending.refresh_from_db()
    assert pending.status == "closed"
    assert ConversationModel.objects.get(pk=invite_chat.id).status == "closed"

    roster = api.get(f"/api/projects/{pid}/team/", **auth("user_dev1")).json()["data"]["members"]
    assert people["dev0"] not in {m["account_id"] for m in roster}
    names = api.get(f"/api/conversations/{chat}/", **auth("user_stranger")).json()["data"]["participants"]
    assert {p["account_id"]: (p["display_name"], p["account_status"]) for p in names}[people["dev0"]] == (
        "NextNode User",
        "deleted",
    )
    gone = api.get(f"/api/developers/{people['dev0']}/", **auth("user_stranger"))
    assert gone.status_code == 403 and gone.json()["error"]["details"]["reason"] == "account_deleted"


@pytest.mark.django_db
def test_a_deleted_developer_project_lead_leaves_the_team_and_the_check_starts(api, auth, people):
    pid = make_project(people)
    assert api.delete("/api/me/account/", **auth("user_lead")).status_code == 200
    seat = TeamMembershipModel.objects.get(team__project_id=pid, account_id=people["lead"])
    assert seat.status == "left"
    assert ActivityCheckModel.objects.get(project_id=pid).status == "pending"
    body = NotificationModel.objects.filter(kind="activity_check").first().body
    assert "The Team Lead deleted their account." in body and "Ada" not in body


@pytest.mark.django_db
def test_when_clerk_refuses_nothing_is_deleted(api, auth, people):
    with override_container(identity_provider=FakeClerk(fail=True)):
        response = api.delete("/api/me/account/", **auth("user_stranger"))
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "IDENTITY_UNAVAILABLE"
    account = AccountModel.objects.get(pk=people["stranger"])
    assert (account.status, account.display_name) == ("active", "Linus")


@pytest.mark.django_db
def test_a_deleted_account_whose_sign_in_survived_is_locked_out(api, auth, people):
    api.delete("/api/me/account/", **auth("user_stranger"))
    response = api.get("/api/projects/", **auth("user_stranger"))
    assert response.status_code == 403
    assert response.json()["error"]["details"]["reason"] == "account_deleted"
    assert api.post("/api/me/account/activate/", **auth("user_stranger")).status_code == 409
