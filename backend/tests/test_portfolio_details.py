"""The profile details on a portfolio: location, LinkedIn and website links,
project roles and descriptions, and experience entries. Domain rules first,
then the API round trip against real PostgreSQL."""

import pytest

from nextnode.domain.accounts import ExperienceKind, Portfolio
from nextnode.domain.errors import ValidationError
from nextnode.infrastructure.container import override_container

REPO = "https://github.com/ada/engine"
BASE = {
    "headline": "Full-stack developer",
    "bio": "",
    "github_username": "ada",
    "skills": ["React"],
    "projects": [],
    "resume_url": None,
    "is_available": True,
}


def make(**changes) -> Portfolio:
    return Portfolio.create(**{**BASE, **changes})


# --- domain -----------------------------------------------------------------------------------


def test_details_are_optional_and_default_to_empty():
    portfolio = make()
    assert (portfolio.location, portfolio.linkedin_url, portfolio.website_url) == ("", None, None)
    assert portfolio.experience == ()


def test_details_are_trimmed_and_kept_in_order():
    portfolio = make(
        location="  Toronto, Canada ",
        linkedin_url="https://www.linkedin.com/in/ada",
        website_url="https://ada.dev",
        projects=[("Engine", REPO, None, " Frontend lead ", " A game engine. ")],
        experience=[
            ("work", "Developer", "Acme", "2022 - Present", "Built the API."),
            ("education", "BSc Computer Science", "Humber", "2020 - 2024", ""),
        ],
    )
    assert portfolio.location == "Toronto, Canada"
    assert (portfolio.projects[0].role, portfolio.projects[0].description) == (
        "Frontend lead",
        "A game engine.",
    )
    assert [e.kind for e in portfolio.experience] == [ExperienceKind.WORK, ExperienceKind.EDUCATION]
    assert portfolio.experience[1].organization == "Humber"


def test_a_project_without_role_or_description_still_works():
    assert make(projects=[("Engine", REPO, None)]).projects[0].role == ""


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"location": "x" * 81}, "location"),
        ({"linkedin_url": "https://example.com/ada"}, "linkedin_url"),
        ({"linkedin_url": "linkedin.com/in/ada"}, "linkedin_url"),
        ({"website_url": "javascript:alert(1)"}, "website_url"),
        ({"projects": [("Engine", REPO, None, "x" * 61, "")]}, "projects.0.role"),
        ({"projects": [("Engine", REPO, None, "", "x" * 301)]}, "projects.0.description"),
        ({"experience": [("hobby", "Chess", "", "", "")]}, "experience.0.kind"),
        ({"experience": [("work", "  ", "", "", "")]}, "experience.0.title"),
        ({"experience": [("work", "Dev", "", "x" * 41, "")]}, "experience.0.period"),
        ({"experience": [("work", "Dev", "", "", "")] * 13}, "experience"),
    ],
)
def test_bad_details_are_reported_on_their_field(changes, field):
    with pytest.raises(ValidationError) as raised:
        make(**changes)
    assert field in raised.value.fields


# --- API --------------------------------------------------------------------------------------

DETAILS = {
    **BASE,
    "location": "Toronto, Canada",
    "linkedin_url": "https://www.linkedin.com/in/ada",
    "website_url": "https://ada.dev",
    "projects": [
        {
            "title": "Engine",
            "repository_url": REPO,
            "role": "Frontend lead",
            "description": "A game engine.",
        }
    ],
    "experience": [
        {"kind": "work", "title": "Developer", "organization": "Acme", "period": "2022 - Present"},
        {"kind": "certification", "title": "AWS Cloud Practitioner"},
    ],
}


@pytest.fixture
def signed_in(verifier, make_token):
    with override_container(token_verifier=verifier):
        yield lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


def onboard(api, auth, sub: str) -> int:
    body = {
        "role": "developer",
        "display_name": "Ada",
        "developer": {"headline": "Backend dev", "github_username": "ada", "skills": ["Python"]},
    }
    response = api.post("/api/onboarding/", data=body, format="json", **auth(sub))
    assert response.status_code == 201, response.json()
    return response.json()["data"]["id"]


@pytest.mark.django_db
def test_details_save_and_read_back(api, signed_in):
    account_id = onboard(api, signed_in, "user_ada")
    saved = api.put("/api/developers/me/portfolio/", data=DETAILS, format="json", **signed_in("user_ada"))
    assert saved.status_code == 200, saved.json()

    data = api.get(f"/api/developers/{account_id}/", **signed_in("user_ada")).json()["data"]
    assert data["location"] == "Toronto, Canada"
    assert data["linkedin_url"] == "https://www.linkedin.com/in/ada"
    assert data["projects"][0] | {"demo_url": None} == {
        "title": "Engine",
        "repository_url": REPO,
        "demo_url": None,
        "role": "Frontend lead",
        "description": "A game engine.",
    }
    assert data["experience"] == [
        {
            "kind": "work",
            "title": "Developer",
            "organization": "Acme",
            "period": "2022 - Present",
            "description": "",
        },
        {
            "kind": "certification",
            "title": "AWS Cloud Practitioner",
            "organization": "",
            "period": "",
            "description": "",
        },
    ]

    # A save without the new fields (an older client) clears them: a save replaces the whole portfolio.
    api.put("/api/developers/me/portfolio/", data=BASE, format="json", **signed_in("user_ada"))
    data = api.get("/api/developers/me/portfolio/", **signed_in("user_ada")).json()["data"]
    assert (data["location"], data["experience"]) == ("", [])


@pytest.mark.django_db
def test_a_bad_entry_is_a_400_on_its_field(api, signed_in):
    onboard(api, signed_in, "user_ada")
    body = {**DETAILS, "experience": [{"kind": "hobby", "title": "Chess"}]}
    response = api.put("/api/developers/me/portfolio/", data=body, format="json", **signed_in("user_ada"))
    assert response.status_code == 400
    assert "experience.0.kind" in response.json()["error"]["fields"]
