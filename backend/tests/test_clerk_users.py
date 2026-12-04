"""Deleting the Clerk user (NN-48, #191), with Clerk's HTTP API faked."""

import io
import urllib.error

import pytest

from nextnode.application.accounts.lifecycle_ports import IdentityUnavailableError
from nextnode.infrastructure.auth import clerk_users
from nextnode.infrastructure.auth.clerk_users import ClerkUserAdmin, UnconfiguredUserAdmin


class Answer:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def http_error(code: int) -> urllib.error.HTTPError:
    return urllib.error.HTTPError("https://api.clerk.com", code, "x", None, io.BytesIO(b"{}"))


def test_it_sends_an_authorised_delete_for_the_user(monkeypatch):
    seen = {}

    def urlopen(request, timeout):
        seen.update(
            url=request.full_url, method=request.get_method(), auth=request.get_header("Authorization")
        )
        return Answer()

    monkeypatch.setattr(clerk_users.urllib.request, "urlopen", urlopen)
    ClerkUserAdmin("sk_test_x").delete_user("user_2abc")
    assert seen == {
        "url": "https://api.clerk.com/v1/users/user_2abc",
        "method": "DELETE",
        "auth": "Bearer sk_test_x",
    }


def test_a_user_already_gone_counts_as_deleted(monkeypatch):
    def urlopen(request, timeout):
        raise http_error(404)

    monkeypatch.setattr(clerk_users.urllib.request, "urlopen", urlopen)
    ClerkUserAdmin("sk_test_x").delete_user("user_2abc")


@pytest.mark.parametrize(
    "error", [http_error(401), http_error(500), urllib.error.URLError("down"), TimeoutError()]
)
def test_any_other_failure_refuses_so_nothing_is_deleted(monkeypatch, error):
    def urlopen(request, timeout):
        raise error

    monkeypatch.setattr(clerk_users.urllib.request, "urlopen", urlopen)
    with pytest.raises(IdentityUnavailableError):
        ClerkUserAdmin("sk_test_x").delete_user("user_2abc")


def test_without_a_secret_key_deleting_is_refused():
    with pytest.raises(IdentityUnavailableError, match="CLERK_SECRET_KEY"):
        UnconfiguredUserAdmin().delete_user("user_2abc")
