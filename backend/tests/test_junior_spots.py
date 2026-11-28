"""A9 (#183): junior spots. The rule without a database, then the API with
real PostgreSQL."""

from dataclasses import replace

import pytest

from nextnode.domain.errors import ForbiddenError, ValidationError
from nextnode.domain.projects import Team, TeamStatus
from nextnode.domain.teams import TeamNotRecruitingError
from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.persistence.models import TeamModel
from tests.conversation_fakes import make_account
from tests.test_start_gate_api import make_project

LEAD = 1


def team(size=5, members=(2,), status=TeamStatus.OPEN) -> Team:
    return Team(
        id=1, project_id=1, status=status, lead_account_id=LEAD, team_size=size, member_account_ids=members
    )


# --- the rule ------------------------------------------------------------------------------------


def test_the_lead_marks_some_of_the_open_spots_as_junior():
    marked = team().with_junior_spots(LEAD, 2)  # 5 people: Lead + 1 member, so 3 open
    assert (marked.open_spots, marked.junior_open_spots) == (3, 2)


@pytest.mark.parametrize("count", [-1, 4])
def test_never_more_than_the_open_spots_and_never_negative(count):
    with pytest.raises(ValidationError) as caught:
        team().with_junior_spots(LEAD, count)
    assert list(caught.value.fields) == ["junior_spots"]


def test_junior_spots_are_never_extra_spots_as_the_team_fills():
    marked = team().with_junior_spots(LEAD, 3)
    assert replace(marked, member_account_ids=(2, 3)).junior_open_spots == 2
    assert replace(marked, member_account_ids=(2, 3, 4, 5)).junior_open_spots == 0  # full
    assert replace(marked, status=TeamStatus.LOCKED).junior_open_spots == 0


def test_only_the_lead_and_only_while_recruiting_with_a_size():
    with pytest.raises(ForbiddenError):
        team().with_junior_spots(2, 1)
    with pytest.raises(TeamNotRecruitingError):
        team(status=TeamStatus.LOCKED).with_junior_spots(LEAD, 0)
    with pytest.raises(TeamNotRecruitingError):
        team(size=None).with_junior_spots(LEAD, 0)


# --- the API ---------------------------------------------------------------------------------------


@pytest.fixture
def auth(make_token, verifier):
    with override_container(token_verifier=verifier):
        yield lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


@pytest.fixture
def people(db):
    ids = {
        "client": make_account("user_client", "Grace", "client"),
        "lead": make_account("user_lead", "Ada", "developer"),
        "outsider": make_account("user_outsider", "Linus", "developer"),
    }
    for n in range(4):
        ids[f"dev{n}"] = make_account(f"user_dev{n}", f"Dev {n}", "developer")
    return ids


@pytest.fixture
def project(people) -> int:
    return make_project(people, members=1)  # size 5: Lead + 1 member, 3 open spots


def spots(api, auth, project, sub="user_lead"):
    return api.get(f"/api/projects/{project}/team/spots/", **auth(sub))


def mark(api, auth, project, count, sub="user_lead"):
    return api.put(
        f"/api/projects/{project}/team/spots/", {"junior_spots": count}, format="json", **auth(sub)
    )


@pytest.mark.django_db
def test_the_lead_marks_junior_spots_and_everyone_sees_them(api, auth, project):
    start = spots(api, auth, project).json()["data"]
    assert (start["open_spots"], start["junior_spots"], start["can_edit"]) == (3, 0, True)

    saved = mark(api, auth, project, 2)
    assert saved.status_code == 200, saved.json()
    assert [s["type"] for s in saved.json()["data"]["spots"]] == ["junior", "junior", "standard"]
    assert TeamModel.objects.get(project_id=project).junior_spots == 2

    seen = spots(api, auth, project, "user_outsider").json()["data"]
    assert (seen["junior_spots"], seen["can_edit"]) == (2, False)
    team = api.get(f"/api/projects/{project}/", **auth("user_client")).json()["data"]["team"]
    assert (team["open_spots"], team["junior_spots"]) == (3, 2)


@pytest.mark.django_db
def test_refusals(api, auth, project):
    assert mark(api, auth, project, 4).status_code == 400  # only 3 open
    assert mark(api, auth, project, 1, "user_dev0").status_code == 403
    assert mark(api, auth, project, 1, "user_client").status_code == 403
    assert mark(api, auth, 999_999, 1).status_code == 404
    assert api.get(f"/api/projects/{project}/team/spots/").status_code == 401
    assert TeamModel.objects.get(project_id=project).junior_spots == 0
