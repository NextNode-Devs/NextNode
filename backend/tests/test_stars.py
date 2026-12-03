"""Client stars (NN-44, #187): the rules with in-memory fakes, then the API
with real PostgreSQL. Clients star developer projects; developers see the count
only; one star per client per project, removable."""

from datetime import datetime

import pytest

from nextnode.application.projects.commands import ProjectDeps, ProposeProjectIdea, PublishClientBrief
from nextnode.application.projects.queries import GetProject, ListMyProjects, SearchProjects
from nextnode.application.stars.use_cases import StarDeps, Stars
from nextnode.domain.errors import ForbiddenError, NotFoundError
from tests.account_fakes import InMemorySkills, NoTransaction
from tests.project_fakes import FixedClock, InMemoryProjects, policy_over
from tests.test_projects_use_cases import BRIEF, CLIENT, DEV, IDEA, NOT_ONBOARDED, OTHER_CLIENT, OTHER_DEV


class InMemoryStars:
    def __init__(self) -> None:
        self.rows: set[tuple[int, int]] = set()

    def add(self, project_id: int, account_id: int, at: datetime) -> None:
        self.rows.add((project_id, account_id))

    def remove(self, project_id: int, account_id: int) -> None:
        self.rows.discard((project_id, account_id))

    def counts(self, project_ids: list[int]) -> dict[int, int]:
        found: dict[int, int] = {}
        for project_id, _ in self.rows:
            if project_id in project_ids:
                found[project_id] = found.get(project_id, 0) + 1
        return found

    def starred(self, account_id: int, project_ids: list[int]) -> set[int]:
        return {p for p, a in self.rows if a == account_id and p in project_ids}


class World:
    def __init__(self) -> None:
        self.projects = InMemoryProjects({1: "Grace", 2: "Other", 3: "Ada", 4: "Linus"})
        self.store = InMemoryStars()
        clock = FixedClock()
        self.policy = policy_over(self.projects)
        self.deps = ProjectDeps(
            self.projects, InMemorySkills(), self.policy, clock, NoTransaction(), self.store
        )
        self.stars = Stars(StarDeps(self.projects, self.store, clock, NoTransaction()))
        self.idea = ProposeProjectIdea(self.deps).execute(DEV, IDEA).id
        self.brief = PublishClientBrief(self.deps).execute(CLIENT, BRIEF).id


@pytest.fixture
def world() -> World:
    return World()


def test_a_client_stars_a_developer_project_once_and_can_remove_it(world):
    first = world.stars.star(CLIENT, world.idea)
    again = world.stars.star(CLIENT, world.idea)
    assert (first.star_count, first.starred_by_me) == (1, True)
    assert again.star_count == 1  # one star per client per project
    assert world.stars.star(OTHER_CLIENT, world.idea).star_count == 2
    removed = world.stars.unstar(CLIENT, world.idea)
    assert (removed.star_count, removed.starred_by_me) == (1, False)
    assert world.stars.unstar(CLIENT, world.idea).star_count == 1  # removing twice is harmless


def test_developers_cannot_star_and_client_briefs_cannot_be_starred(world):
    for actor in (DEV, OTHER_DEV):
        with pytest.raises(ForbiddenError):
            world.stars.star(actor, world.idea)
    with pytest.raises(ForbiddenError):
        world.stars.star(OTHER_CLIENT, world.brief)
    with pytest.raises(NotFoundError):
        world.stars.star(CLIENT, 999)
    with pytest.raises(NotFoundError):
        world.stars.star(NOT_ONBOARDED, world.idea)
    assert world.store.rows == set()


def test_project_responses_carry_the_count_and_only_the_viewers_own_star(world):
    world.stars.star(CLIENT, world.idea)
    world.stars.star(OTHER_CLIENT, world.idea)
    world.stars.unstar(OTHER_CLIENT, world.idea)

    seen_by_starrer = GetProject(world.deps).execute(CLIENT, world.idea)
    seen_by_other = GetProject(world.deps).execute(OTHER_CLIENT, world.idea)
    seen_by_owner = GetProject(world.deps).execute(DEV, world.idea)
    assert (seen_by_starrer.star_count, seen_by_starrer.starred_by_me) == (1, True)
    assert (seen_by_other.star_count, seen_by_other.starred_by_me) == (1, False)
    assert (seen_by_owner.star_count, seen_by_owner.starred_by_me) == (1, False)

    cards = SearchProjects(world.projects, world.policy, world.store).execute(CLIENT).results
    by_id = {card.id: card for card in cards}
    assert (by_id[world.idea].star_count, by_id[world.idea].starred_by_me) == (1, True)
    assert by_id[world.brief].star_count == 0

    mine = ListMyProjects(world.projects, world.store).execute(DEV)
    assert [(m.project.id, m.project.star_count) for m in mine] == [(world.idea, 1)]


# --- the API -------------------------------------------------------------------------------------------

api_tests = pytest.mark.django_db


@pytest.fixture
def setup(api, verifier, make_token):
    from nextnode.infrastructure.container import override_container
    from tests.test_projects_api import BRIEF as BRIEF_BODY
    from tests.test_projects_api import IDEA as IDEA_BODY

    with override_container(token_verifier=verifier):

        def auth(sub):
            return {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}

        def onboard(sub, role, name):
            body: dict = {"role": role, "display_name": name}
            if role == "developer":
                body["developer"] = {"headline": "Backend dev", "skills": ["Python"]}
            else:
                body["client"] = {"company_name": "Acme", "industry": "Retail"}
            assert api.post("/api/onboarding/", data=body, format="json", **auth(sub)).status_code == 201

        onboard("client_grace", "client", "Grace")
        onboard("client_other", "client", "Other")
        onboard("dev_ada", "developer", "Ada")
        onboard("dev_linus", "developer", "Linus")
        idea = api.post("/api/project-ideas/", data=IDEA_BODY, format="json", **auth("dev_ada"))
        brief = api.post("/api/projects/", data=BRIEF_BODY, format="json", **auth("client_grace"))
        yield auth, idea.json()["data"]["id"], brief.json()["data"]["id"]


@api_tests
def test_api_clients_star_and_unstar_and_everyone_sees_the_count(api, setup):
    auth, idea, brief = setup
    url = f"/api/projects/{idea}/star/"
    assert api.post(url).status_code == 401

    starred = api.post(url, **auth("client_grace"))
    assert starred.status_code == 200, starred.json()
    assert starred.json()["data"] == {"project_id": idea, "star_count": 1, "starred_by_me": True}
    assert api.post(url, **auth("client_grace")).json()["data"]["star_count"] == 1
    assert api.post(url, **auth("client_other")).json()["data"]["star_count"] == 2

    detail = api.get(f"/api/projects/{idea}/", **auth("client_grace")).json()["data"]
    assert (detail["star_count"], detail["starred_by_me"]) == (2, True)
    owner_view = api.get(f"/api/projects/{idea}/", **auth("dev_ada")).json()["data"]
    assert (owner_view["star_count"], owner_view["starred_by_me"]) == (2, False)
    listed = api.get("/api/projects/", **auth("dev_linus")).json()["data"]["results"]
    assert {p["id"]: p["star_count"] for p in listed} == {idea: 2, brief: 0}
    mine = api.get("/api/projects/mine/", **auth("dev_ada")).json()["data"]
    assert mine[0]["project"]["star_count"] == 2

    removed = api.delete(url, **auth("client_grace"))
    assert removed.status_code == 200
    assert removed.json()["data"] == {"project_id": idea, "star_count": 1, "starred_by_me": False}


@api_tests
def test_api_refuses_developers_client_briefs_and_unknown_projects(api, setup):
    auth, idea, brief = setup
    developer = api.post(f"/api/projects/{idea}/star/", **auth("dev_linus"))
    assert developer.status_code == 403
    assert developer.json()["error"]["message"] == "Only clients can star projects."
    assert api.post(f"/api/projects/{idea}/star/", **auth("dev_ada")).status_code == 403
    on_brief = api.post(f"/api/projects/{brief}/star/", **auth("client_other"))
    assert on_brief.status_code == 403
    assert api.post("/api/projects/999999/star/", **auth("client_grace")).status_code == 404
    assert api.get(f"/api/projects/{idea}/", **auth("dev_ada")).json()["data"]["star_count"] == 0
