"""A6 (#180): developer matching on the server. The rule is checked against the
same cases as the browser's ``match.test.ts``, so both give the same score;
then GET /api/projects/{id}/developer-matches/ with real PostgreSQL."""

from dataclasses import replace
from datetime import date

import pytest

from nextnode.domain.accounts import (
    Account,
    AccountStatus,
    DeveloperProfile,
    Portfolio,
    Role,
    SkillName,
)
from nextnode.domain.accounts.match import match_reason, rank_key, score_match
from nextnode.domain.projects import Project, ProjectDetails, ProjectKind, Team
from nextnode.infrastructure.container import get_container, override_container
from nextnode.infrastructure.persistence.accounts import DjangoAccountRepository, DjangoSkillRepository
from nextnode.infrastructure.persistence.models import AccountModel
from nextnode.infrastructure.persistence.portfolios import DjangoPortfolioRepository


def s(label: str) -> SkillName:
    return SkillName(label.casefold(), label)


# --- the rule: the browser's cases ---------------------------------------------------------------


def test_counts_the_required_skills_the_developer_has_plus_availability_and_says_why():
    required = tuple(s(x) for x in ("React", "Django", "PostgreSQL", "TypeScript", "Docker"))
    match = score_match(
        required, tuple(s(x) for x in ("React", "Django", "PostgreSQL", "TypeScript", "Go")), True
    )
    assert match.reason == "4 of 5 required skills, available now"
    assert match.score == 83  # 5 of 6 points
    assert [m.label for m in match.missing_skills] == ["Docker"]


def test_compares_skills_case_insensitively_and_ignores_skills_the_project_doesnt_need():
    match = score_match((SkillName("react", "React"),), (SkillName("REACT ", "react"), s("Rust")), False)
    assert match.reason == "1 of 1 required skill, not available right now"
    assert match.score == 50


def test_counts_a_skill_listed_twice_on_the_project_once():
    assert score_match((s("React"), SkillName("react", "react")), (), False).required_count == 1


def test_scores_on_availability_alone_when_the_project_lists_no_skills():
    assert (score_match((), (), True).score, score_match((), (), False).score) == (100, 0)
    assert score_match((), (), True).reason == "No required skills listed, available now"


def test_halves_round_up_like_the_browser():
    # 1 of 7 points is 14.28 -> 14; 1 of 8 is 12.5 -> 13 (Python's round() would give 12).
    seven = tuple(s(f"S{i}") for i in range(7))
    assert score_match(seven, (s("S0"),), False).score == 13


def test_reads_naturally_for_none_and_all():
    assert match_reason(0, 3, False) == "0 of 3 required skills, not available right now"
    assert match_reason(3, 3, True) == "3 of 3 required skills, available now"


def test_puts_the_best_match_first_then_more_skills_then_by_name():
    req = (s("A"), s("B"))
    people = {
        "Al": score_match(req, (s("A"),), False),  # 33
        "Bo": score_match(req, (s("A"), s("B")), False),  # 67, two skills
        "Cy": score_match(req, (), False),  # 0
        "Di": score_match(req, (s("A"), s("B")), True),  # 100
    }
    ranked = sorted(people, key=lambda name: rank_key(people[name], name, 0))
    assert ranked == ["Di", "Bo", "Al", "Cy"]


# --- the endpoint (PostgreSQL) -------------------------------------------------------------------


@pytest.fixture
def auth(make_token, verifier):
    with override_container(token_verifier=verifier):
        yield lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


def add_dev(clerk_id: str, name: str, skills: tuple[str, ...], available: bool = False) -> int:
    skill_repo = DjangoSkillRepository()
    profile = DeveloperProfile.create("Developer", "", None, list(skills))
    profile = DeveloperProfile(
        profile.headline, "", None, tuple(skill_repo.upsert_many(list(profile.skills)))
    )
    account = DjangoAccountRepository().add(Account.onboard(clerk_id, Role.DEVELOPER, name, profile))
    assert account.id is not None
    if available:
        DjangoPortfolioRepository().save(
            account.id, Portfolio.from_onboarding(profile).with_availability(True)
        )
    return account.id


@pytest.fixture
def project(db) -> int:
    lead = add_dev("user_lead", "Ada", ("React",))
    member = add_dev("user_member", "Margaret", ("React", "Django"), True)
    add_dev("user_bo", "Bo", ("React", "Django"), True)
    add_dev("user_cy", "Cy", ("React",))
    add_dev("user_di", "Di", ("Rust",), True)
    add_dev("user_inactive", "Pat", ("React", "Django"), True)
    AccountModel.objects.filter(clerk_user_id="user_inactive").update(status=AccountStatus.INACTIVE.value)
    skills = tuple(DjangoSkillRepository().upsert_many([s("React"), s("Django")]))
    details = ProjectDetails("Habit tracker", "A habit tracker with streaks.", skills, date(2027, 6, 1), None)
    repo = get_container().projects
    record = repo.add(Project.publish(ProjectKind.DEVELOPER, lead, details), Team.for_new_project(lead))
    repo.save_team(replace(record.team, team_size=5, member_account_ids=(member,)))
    assert record.project.id is not None
    return record.project.id


def matches(api, auth, project, params="", sub="user_lead"):
    return api.get(f"/api/projects/{project}/developer-matches/{params}", **auth(sub))


@pytest.mark.django_db
def test_the_lead_gets_everyone_who_could_join_best_first_with_reasons(api, auth, project):
    response = matches(api, auth, project)
    assert response.status_code == 200, response.json()
    data = response.json()["data"]
    assert [x["label"] for x in data["required_skills"]] == ["Django", "React"]
    rows = [
        (r["developer"]["display_name"], r["match"]["score"], r["match"]["reason"]) for r in data["results"]
    ]
    assert rows == [
        ("Bo", 100, "2 of 2 required skills, available now"),
        ("Cy", 33, "1 of 2 required skills, not available right now"),
        ("Di", 33, "0 of 2 required skills, available now"),
    ]
    # Not listed: the Lead (Ada), the member (Margaret), the deactivated account (Pat).
    # Suggestions need at least one required skill, so Di isn't suggested.
    names = {r["developer"]["account_id"]: r["developer"]["display_name"] for r in data["results"]}
    assert [names[i] for i in data["suggested_account_ids"]] == ["Bo", "Cy"]
    assert data["results"][1]["match"]["missing_skills"][0]["label"] == "Django"


@pytest.mark.django_db
def test_the_directory_filters_apply(api, auth, project):
    available = matches(api, auth, project, "?available=true").json()["data"]["results"]
    assert [r["developer"]["display_name"] for r in available] == ["Bo", "Di"]
    rust = matches(api, auth, project, "?skills=rust").json()["data"]["results"]
    assert [r["developer"]["display_name"] for r in rust] == ["Di"]
    new = matches(api, auth, project, "?new_talent=true").json()["data"]["results"]
    assert len(new) == 3  # every account here was created today
    assert matches(api, auth, project, "?new_talent=yes").status_code == 400


@pytest.mark.django_db
def test_only_the_team_lead_sees_matches(api, auth, project):
    assert matches(api, auth, project, sub="user_member").status_code == 403
    assert matches(api, auth, project, sub="user_bo").status_code == 403
    assert matches(api, auth, 999_999).status_code == 404
    assert api.get(f"/api/projects/{project}/developer-matches/").status_code == 401
