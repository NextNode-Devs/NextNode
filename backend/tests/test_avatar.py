"""Profile pictures: the address is read from Clerk, never taken from the browser."""

import io
import json
import urllib.error
from unittest import mock

import pytest

from nextnode.application.accounts.avatar import SyncAvatar, usable
from nextnode.application.accounts.lifecycle_ports import IdentityUnavailableError
from nextnode.application.ports import Actor
from nextnode.domain.errors import ForbiddenError
from nextnode.infrastructure.auth.clerk_users import ClerkUserAdmin, UnconfiguredUserAdmin
from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.persistence.models import AccountModel

PIC = "https://img.clerk.com/abc123"


class FakeImages:
    def __init__(self, url: str | None = PIC, fail: bool = False) -> None:
        self.url, self.fail, self.asked = url, fail, []

    def image_url(self, clerk_user_id: str) -> str | None:
        self.asked.append(clerk_user_id)
        if self.fail:
            raise IdentityUnavailableError("Clerk is down.")
        return self.url


class Store:
    def __init__(self) -> None:
        self.saved: dict[int, str] = {}

    def set_avatar(self, account_id: int, url: str) -> None:
        self.saved[account_id] = url


# --- use case -----------------------------------------------------------------------------------


def test_the_picture_comes_from_the_signed_in_users_own_clerk_record():
    images, store = FakeImages(), Store()
    view = SyncAvatar(images, store).execute(Actor("user_ada", None, account_id=1))
    assert (view.avatar_url, images.asked, store.saved) == (PIC, ["user_ada"], {1: PIC})


def test_no_picture_clears_it():
    store = Store()
    assert (
        SyncAvatar(FakeImages(None), store).execute(Actor("user_ada", None, account_id=1)).avatar_url is None
    )
    assert store.saved == {1: ""}


def test_an_account_must_exist_first():
    with pytest.raises(ForbiddenError):
        SyncAvatar(FakeImages(), Store()).execute(Actor("user_new", None))


@pytest.mark.parametrize(
    "url", ["http://img.clerk.com/a", "javascript:alert(1)", "https://x.io/" + "a" * 500, "https://a b"]
)
def test_only_a_plain_https_address_is_kept(url):
    assert usable(url) == ""


# --- Clerk adapter ------------------------------------------------------------------------------


def respond(body: dict):
    return mock.patch("urllib.request.urlopen", return_value=io.BytesIO(json.dumps(body).encode()))


def test_clerk_says_whether_a_picture_was_uploaded():
    admin = ClerkUserAdmin("sk_test")
    with respond({"has_image": True, "image_url": PIC}):
        assert admin.image_url("user_ada") == PIC
    with respond({"has_image": False, "image_url": "https://img.clerk.com/generated"}):
        assert admin.image_url("user_ada") is None


def test_clerk_failures_are_reported_without_changing_anything():
    error = urllib.error.HTTPError("u", 500, "boom", {}, None)  # type: ignore[arg-type]
    with mock.patch("urllib.request.urlopen", side_effect=error), pytest.raises(IdentityUnavailableError):
        ClerkUserAdmin("sk_test").image_url("user_ada")
    with pytest.raises(IdentityUnavailableError):
        UnconfiguredUserAdmin().image_url("user_ada")


# --- API ----------------------------------------------------------------------------------------


@pytest.fixture
def signed_in(verifier, make_token):
    def headers(sub: str) -> dict:
        return {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}

    return headers


def onboard(api, auth) -> int:
    body = {
        "role": "developer",
        "display_name": "Ada",
        "developer": {"headline": "Backend dev", "github_username": "ada", "skills": ["Python"]},
    }
    response = api.post("/api/onboarding/", data=body, format="json", **auth("user_ada"))
    assert response.status_code == 201, response.json()
    return response.json()["data"]["id"]


@pytest.mark.django_db
def test_syncing_stores_the_picture_and_the_portfolio_shows_it(api, verifier, signed_in):
    images = FakeImages()
    with override_container(token_verifier=verifier, profile_images=images):
        account_id = onboard(api, signed_in)
        response = api.post("/api/me/avatar/", **signed_in("user_ada"))
        assert response.status_code == 200, response.json()
        assert response.json()["data"] == {"avatar_url": PIC}
        assert AccountModel.objects.get(pk=account_id).avatar_url == PIC
        portfolio = api.get(f"/api/developers/{account_id}/", **signed_in("user_ada")).json()["data"]
        assert portfolio["avatar_url"] == PIC


@pytest.mark.django_db
def test_clerk_down_is_an_error_and_keeps_the_old_picture(api, verifier, signed_in):
    with override_container(token_verifier=verifier, profile_images=FakeImages(fail=True)):
        account_id = onboard(api, signed_in)
        AccountModel.objects.filter(pk=account_id).update(avatar_url=PIC)
        response = api.post("/api/me/avatar/", **signed_in("user_ada"))
        assert response.status_code >= 400
        assert response.json()["error"]["message"] == "Clerk is down."
        assert AccountModel.objects.get(pk=account_id).avatar_url == PIC
