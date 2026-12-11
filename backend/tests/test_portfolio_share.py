"""Q4: portfolio share links. The link's rules without a database, then the
API with real PostgreSQL: the developer's controls, the public page, and the
rate limit on the only public data endpoint."""

from datetime import UTC, datetime, timedelta

import pytest
from django.core.cache import cache

from nextnode.domain.accounts.portfolio_share import PortfolioShareLink
from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.persistence.account_lifecycle import DjangoAccountLifecycleStore
from nextnode.infrastructure.persistence.models import (
    AccountModel,
    DeveloperProfileModel,
    PortfolioProjectModel,
)
from nextnode.infrastructure.persistence.portfolio_share_models import PortfolioShareLinkModel
from nextnode.presentation.api.portfolio_shares import PublicShareThrottle
from tests.conversation_fakes import make_account

T0 = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
TOKEN = "t" * 43
MINE = "/api/developers/me/portfolio/share/"
PUBLIC_FIELDS = {
    "display_name",
    "avatar_url",
    "headline",
    "bio",
    "github_username",
    "github_url",
    "skills",
    "projects",
    "is_available",
    # The profile details the developer wrote for their portfolio (all optional).
    "location",
    "linkedin_url",
    "website_url",
    "experience",
}

# --- the link (no database) ---------------------------------------------------------------------


@pytest.mark.parametrize("token", ["", "short", "x" * 42, "x" * 65])
def test_a_token_must_hold_256_random_bits(token):
    with pytest.raises(ValueError):
        PortfolioShareLink.create(1, token, T0)


def test_revoke_stops_a_link_once():
    made = PortfolioShareLink.create(1, TOKEN, T0)
    assert made.is_live
    revoked = made.revoke(T0)
    assert not revoked.is_live
    assert revoked.revoke(T0 + timedelta(days=1)) == revoked  # the first revoke time stays


# --- end to end --------------------------------------------------------------------------------


class Clock:
    def __init__(self) -> None:
        self.at = T0

    def now(self) -> datetime:
        return self.at


@pytest.fixture(autouse=True)
def fresh_rate_limit():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def auth(make_token, verifier):
    with override_container(token_verifier=verifier, clock=Clock()):
        yield lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


@pytest.fixture
def people(db):
    ids = {
        "ada": make_account("user_ada", "Ada", "developer"),
        "linus": make_account("user_linus", "Linus", "developer"),
        "grace": make_account("user_grace", "Grace", "client"),
    }
    for key in ("ada", "linus"):
        DeveloperProfileModel.objects.get_or_create(account_id=ids[key], defaults={"headline": "Developer"})
    DeveloperProfileModel.objects.filter(account_id=ids["ada"]).update(
        headline="Backend developer",
        bio="Builds APIs.",
        github_username="ada",
        resume_url="https://example.com/ada-resume.pdf",
        is_available=True,
    )
    PortfolioProjectModel.objects.filter(developer_id=ids["ada"]).delete()
    PortfolioProjectModel.objects.create(
        developer_id=ids["ada"], position=0, title="Payments API", repository_url="https://github.com/ada/pay"
    )
    return ids


def share(api, auth, sub="user_ada"):
    return api.post(MINE, **auth(sub))


def public(api, token, **extra):
    return api.get(f"/api/share/portfolios/{token}/", **extra)


@pytest.mark.django_db
def test_the_developer_shares_and_anyone_reads_public_fields_only(api, auth, people):
    assert api.get(MINE, **auth("user_ada")).json()["data"] == {"token": None, "created_at": None}

    made = share(api, auth)
    assert made.status_code == 201, made.json()
    token = made.json()["data"]["token"]
    assert len(token) >= 43
    assert made.json()["data"]["created_at"] == T0.isoformat()
    assert api.get(MINE, **auth("user_ada")).json()["data"]["token"] == token

    # Signed out: no Authorization header at all.
    shown = public(api, token)
    assert shown.status_code == 200, shown.json()
    data = shown.json()["data"]
    assert set(data) == PUBLIC_FIELDS  # an allow-list: nothing else leaves
    assert (data["display_name"], data["github_url"]) == ("Ada", "https://github.com/ada")
    assert [p["title"] for p in data["projects"]] == ["Payments API"]
    assert "ada-resume" not in shown.content.decode()
    assert shown["Cache-Control"] == "no-store"

    # Signed in as someone else: the same page, nothing extra.
    assert public(api, token, **auth("user_grace")).json()["data"] == data


@pytest.mark.django_db
def test_a_new_link_or_revoke_stops_the_old_one(api, auth, people):
    first = share(api, auth).json()["data"]["token"]
    second = share(api, auth).json()["data"]["token"]
    assert first != second
    assert public(api, first).status_code == 404
    assert public(api, second).status_code == 200

    revoked = api.delete(MINE, **auth("user_ada"))
    assert revoked.status_code == 200
    assert revoked.json()["data"] == {"token": None, "created_at": None}
    assert public(api, second).status_code == 404
    assert PortfolioShareLinkModel.objects.filter(account_id=people["ada"], revoked_at=None).count() == 0


@pytest.mark.django_db
def test_unknown_revoked_and_malformed_links_answer_the_same(api, auth, people):
    token = share(api, auth).json()["data"]["token"]
    api.delete(MINE, **auth("user_ada"))
    answers = [public(api, token), public(api, "x" * 43), public(api, "nope")]
    assert {a.status_code for a in answers} == {404}
    assert answers[0].json() == answers[1].json() == answers[2].json()


@pytest.mark.django_db
def test_only_a_signed_in_developer_manages_their_own_link(api, auth, people):
    assert api.get(MINE).status_code == 401
    assert api.post(MINE).status_code == 401
    assert api.delete(MINE).status_code == 401
    assert share(api, auth, "user_grace").status_code == 403  # clients have no portfolio

    ada = share(api, auth).json()["data"]["token"]
    # Linus's revoke and new link touch only his own; Ada's keeps working.
    assert api.delete(MINE, **auth("user_linus")).status_code == 200
    assert share(api, auth, "user_linus").status_code == 201
    assert public(api, ada).status_code == 200
    assert api.get(MINE, **auth("user_ada")).json()["data"]["token"] == ada


@pytest.mark.django_db
def test_a_deactivated_developers_link_stops_working(api, auth, people):
    token = share(api, auth).json()["data"]["token"]
    AccountModel.objects.filter(pk=people["ada"]).update(status="inactive")
    assert public(api, token).status_code == 404


@pytest.mark.django_db
def test_the_public_endpoint_is_rate_limited(api, auth, people, monkeypatch):
    monkeypatch.setattr(PublicShareThrottle, "rate", "3/min")
    token = share(api, auth).json()["data"]["token"]
    codes = [public(api, token).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]


@pytest.mark.django_db
def test_wrong_guesses_count_against_the_rate_limit(api, auth, people, monkeypatch):
    monkeypatch.setattr(PublicShareThrottle, "rate", "3/min")
    token = share(api, auth).json()["data"]["token"]
    for n in range(3):
        assert public(api, f"{n}" * 43).status_code == 404
    assert public(api, token).status_code == 429


@pytest.mark.django_db
def test_deleting_the_account_erases_its_share_links(api, auth, people):
    share(api, auth)
    token = share(api, auth).json()["data"]["token"]  # one revoked link, one live
    linus = share(api, auth, "user_linus").json()["data"]["token"]
    DjangoAccountLifecycleStore().erase(people["ada"])
    assert not PortfolioShareLinkModel.objects.filter(account_id=people["ada"]).exists()
    assert public(api, token).status_code == 404
    assert public(api, linus).status_code == 200  # nobody else's link is touched
