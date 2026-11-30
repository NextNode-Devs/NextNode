"""The NextNode GitHub App's adapter for ``GitHubApi`` (#199). The only module
that talks to GitHub.

- Authenticates as the app with a 10-minute JWT signed by the app's private key,
  then exchanges it for an **installation token** (1 hour, only the repositories
  the client chose), cached in memory until shortly before it expires.
- Tokens and the key never leave the server and are never logged.
- Webhooks are checked against ``X-Hub-Signature-256`` (HMAC-SHA256 with the
  webhook secret) before anything is read.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import time
import urllib.error
import urllib.request
from base64 import b64encode
from collections.abc import Callable
from typing import Any

import jwt

from nextnode.application.repos.ports import (
    GitHubRefusedError,
    GitHubUnavailableError,
    InstallationInfo,
    InvalidGitHubWebhookError,
    RepoInfo,
    WebhookDelivery,
)
from nextnode.domain.repos import RepoRole

logger = logging.getLogger(__name__)
API_VERSION = "2022-11-28"
USER_AGENT = "NextNode-GitHub-App"  # a generic client name; no personal details
TEMPLATE_WAIT_TRIES = 10  # GitHub copies a template a few seconds after answering; wait up to ~10 s


def verify_signature(secret: str, body: bytes, signature: str | None) -> bool:
    expected = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return bool(signature) and hmac.compare_digest(expected, signature or "")


def parse_delivery(
    secret: str, body: bytes, signature: str | None, delivery_id: str, event: str
) -> WebhookDelivery:
    if not verify_signature(secret, body, signature):
        raise InvalidGitHubWebhookError("The GitHub signature is missing or invalid.")
    try:
        payload = json.loads(body)
    except ValueError as exc:
        raise InvalidGitHubWebhookError("The GitHub event could not be read.") from exc
    if not delivery_id or not event or not isinstance(payload, dict):
        raise InvalidGitHubWebhookError("The GitHub event is missing its delivery id or type.")
    return WebhookDelivery(delivery_id, event, payload)


class GitHubAppClient:
    def __init__(
        self,
        app_id: str,
        slug: str,
        private_key: str,
        webhook_secret: str,
        template_repo: str,
        api_url: str = "https://api.github.com",
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._app_id = app_id
        self._slug = slug
        self._key = private_key
        self._secret = webhook_secret
        self._template = template_repo
        self._api = api_url.rstrip("/")
        self._tokens: dict[int, tuple[str, float]] = {}
        self._sleep = sleep

    @property
    def configured(self) -> bool:
        return True

    # --- authentication ---------------------------------------------------------------------------

    def _app_jwt(self) -> str:
        now = int(time.time())
        return jwt.encode(
            {"iat": now - 60, "exp": now + 540, "iss": self._app_id}, self._key, algorithm="RS256"
        )

    def _token(self, installation_id: int) -> str:
        cached = self._tokens.get(installation_id)
        if cached and cached[1] - 120 > time.time():
            return cached[0]
        data = self._call(
            "POST", f"/app/installations/{installation_id}/access_tokens", auth=f"Bearer {self._app_jwt()}"
        )
        expires = time.time() + 3600  # GitHub's installation tokens last an hour
        self._tokens[installation_id] = (data["token"], expires)
        return data["token"]

    def _call(
        self,
        method: str,
        path: str,
        body: dict | None = None,
        *,
        auth: str | None = None,
        installation_id: int | None = None,
        quiet: bool = False,
    ) -> Any:
        if auth is None and installation_id is not None:
            auth = f"token {self._token(installation_id)}"
        url = self._api + path
        if not url.startswith("https://"):  # only GitHub's API, never file: or other schemes
            raise GitHubUnavailableError("The GitHub API address must use https.")
        request = urllib.request.Request(  # noqa: S310 (https checked above)
            url,
            data=json.dumps(body).encode() if body is not None else None,
            method=method,
            headers={
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": API_VERSION,
                "User-Agent": USER_AGENT,
                **({"Authorization": auth} if auth else {}),
                **({"Content-Type": "application/json"} if body is not None else {}),
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=15) as response:  # noqa: S310 (https checked above)
                raw = response.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as exc:
            message = _github_message(exc)
            log = logger.debug if quiet else logger.warning
            log("GitHub %s %s answered %s: %s", method, path.split("?")[0], exc.code, message)
            if exc.code in (401, 403, 404, 409, 422):
                raise GitHubRefusedError(message) from exc
            raise GitHubUnavailableError("GitHub could not be reached. Try again in a moment.") from exc
        except (urllib.error.URLError, TimeoutError) as exc:
            raise GitHubUnavailableError("GitHub could not be reached. Try again in a moment.") from exc

    # --- GitHubApi ----------------------------------------------------------------------------------

    def install_url(self, state: str) -> str:
        return f"https://github.com/apps/{self._slug}/installations/new?state={state}"

    def installation(self, installation_id: int) -> InstallationInfo:
        data = self._call("GET", f"/app/installations/{installation_id}", auth=f"Bearer {self._app_jwt()}")
        account = data["account"]
        return InstallationInfo(account["login"], account["type"])

    def installation_repositories(self, installation_id: int) -> list[str]:
        data = self._call("GET", "/installation/repositories?per_page=100", installation_id=installation_id)
        return [r["full_name"] for r in data.get("repositories", [])]

    def create_from_template(
        self, installation_id: int, owner: str, name: str, private: bool, description: str
    ) -> RepoInfo:
        data = self._call(
            "POST",
            f"/repos/{self._template}/generate",
            {"owner": owner, "name": name, "private": private, "description": description[:350]},
            installation_id=installation_id,
        )
        info = RepoInfo(data["full_name"], data["html_url"], data.get("default_branch") or "main")
        self._wait_for_branch(installation_id, info.full_name, info.default_branch)
        return info

    def _wait_for_branch(self, installation_id: int, full_name: str, branch: str) -> None:
        """The new repository is empty until GitHub finishes copying the template. Writing to it
        sooner puts our CODEOWNERS under the template's own and protection finds no branch."""
        for attempt in range(TEMPLATE_WAIT_TRIES):
            try:
                path = f"/repos/{full_name}/branches/{branch}"
                self._call("GET", path, installation_id=installation_id, quiet=True)
                return
            except GitHubRefusedError:
                if attempt < TEMPLATE_WAIT_TRIES - 1:
                    self._sleep(1)
        logger.warning("GitHub had not finished copying the template into %s", full_name)

    def repository(self, installation_id: int, full_name: str) -> RepoInfo:
        data = self._call("GET", f"/repos/{full_name}", installation_id=installation_id)
        return RepoInfo(data["full_name"], data["html_url"], data.get("default_branch") or "main")

    def protect_branch(self, installation_id: int, full_name: str, branch: str, required_check: str) -> None:
        self._call(
            "PUT",
            f"/repos/{full_name}/branches/{branch}/protection",
            {
                "required_status_checks": {"strict": True, "contexts": [required_check]},
                "enforce_admins": False,
                "required_pull_request_reviews": {
                    "required_approving_review_count": 1,
                    "require_code_owner_reviews": True,
                },
                "restrictions": None,
                "allow_force_pushes": False,
                "allow_deletions": False,
            },
            installation_id=installation_id,
        )

    def put_file(self, installation_id: int, full_name: str, path: str, content: str, message: str) -> None:
        existing = None
        try:
            existing = self._call(
                "GET", f"/repos/{full_name}/contents/{path}", installation_id=installation_id
            )
        except GitHubRefusedError:
            pass  # not there yet
        body = {"message": message, "content": b64encode(content.encode()).decode()}
        if isinstance(existing, dict) and existing.get("sha"):
            body["sha"] = existing["sha"]
        self._call("PUT", f"/repos/{full_name}/contents/{path}", body, installation_id=installation_id)

    def set_collaborator(self, installation_id: int, full_name: str, login: str, role: RepoRole) -> bool:
        answer = self._call(
            "PUT",
            f"/repos/{full_name}/collaborators/{login}",
            {"permission": role.value},
            installation_id=installation_id,
        )
        return isinstance(answer, dict)  # 201 with the invitation; 204 when access applied directly

    def membership(self, installation_id: int, full_name: str, login: str) -> str:
        try:
            path = f"/repos/{full_name}/collaborators/{login}"
            self._call("GET", path, installation_id=installation_id, quiet=True)
            return "collaborator"  # 204
        except GitHubRefusedError:
            pass  # 404: not a collaborator
        path = f"/repos/{full_name}/invitations?per_page=100"
        for invitation in self._call("GET", path, installation_id=installation_id) or []:
            if (invitation.get("invitee") or {}).get("login", "").casefold() != login.casefold():
                continue
            if not invitation.get("expired"):
                return "invited"
            # GitHub's invitations last 7 days; withdraw an expired one so a fresh one can go out.
            gone = f"/repos/{full_name}/invitations/{invitation['id']}"
            self._call("DELETE", gone, installation_id=installation_id)
        return "none"

    def remove_collaborator(self, installation_id: int, full_name: str, login: str) -> None:
        self._call("DELETE", f"/repos/{full_name}/collaborators/{login}", installation_id=installation_id)
        # A pending invitation isn't a collaborator yet: withdraw it too.
        invitations = (
            self._call("GET", f"/repos/{full_name}/invitations", installation_id=installation_id) or []
        )
        for invitation in invitations:
            if (invitation.get("invitee") or {}).get("login", "").casefold() == login.casefold():
                self._call(
                    "DELETE",
                    f"/repos/{full_name}/invitations/{invitation['id']}",
                    installation_id=installation_id,
                )

    def collaborators(self, installation_id: int, full_name: str) -> dict[str, str]:
        data = self._call(
            "GET",
            f"/repos/{full_name}/collaborators?affiliation=direct&per_page=100",
            installation_id=installation_id,
        )
        result = {}
        for person in data or []:
            permissions = person.get("permissions") or {}
            name = next(
                (p for p in ("admin", "maintain", "push", "triage", "pull") if permissions.get(p)), "pull"
            )
            result[person["login"]] = name
        return result

    def transfer(self, installation_id: int, full_name: str, new_owner: str) -> None:
        self._call(
            "POST", f"/repos/{full_name}/transfer", {"new_owner": new_owner}, installation_id=installation_id
        )

    def verify_webhook(
        self, body: bytes, signature: str | None, delivery_id: str, event: str
    ) -> WebhookDelivery:
        return parse_delivery(self._secret, body, signature, delivery_id, event)


def _github_message(exc: urllib.error.HTTPError) -> str:
    """GitHub's own explanation (safe: it describes the request, never our token)."""
    try:
        data = json.loads(exc.read() or b"{}")
    except ValueError:
        data = {}
    message = data.get("message") or f"GitHub answered {exc.code}."
    errors = data.get("errors") or []
    details = "; ".join(e.get("message", "") for e in errors if isinstance(e, dict) and e.get("message"))
    return f"{message} ({details})" if details else message


class UnconfiguredGitHub:
    """When the GitHub App settings aren't set: every call says so."""

    @property
    def configured(self) -> bool:
        return False

    def __getattr__(self, name: str):
        def refuse(*args, **kwargs):
            raise GitHubUnavailableError("The NextNode GitHub App isn't set up on this server yet.")

        return refuse
