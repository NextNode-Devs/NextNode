"""A GitHub that lives in memory, for tests and CI (``GITHUB_FAKE=true``).

It behaves like GitHub where NextNode depends on it: installations have an
account, organisations can get repositories from the template and personal
accounts can't, collaborators come and go, and webhooks are signature-checked
exactly as GitHub's are (with the configured webhook secret).
"""

from __future__ import annotations

from dataclasses import dataclass, field

from nextnode.application.repos.ports import GitHubRefusedError, InstallationInfo, RepoInfo, WebhookDelivery
from nextnode.domain.repos import RepoRole
from nextnode.infrastructure.github.client import parse_delivery


@dataclass
class FakeRepo:
    full_name: str
    collaborators: dict[str, str] = field(default_factory=dict)
    protected: dict[str, str] = field(default_factory=dict)  # branch -> required check
    files: dict[str, str] = field(default_factory=dict)


class FakeGitHub:
    def __init__(self, webhook_secret: str = "github-test-secret") -> None:  # noqa: S107 (test-only value)
        self._secret = webhook_secret
        self.installations: dict[int, InstallationInfo] = {}
        self.access: dict[int, set[str]] = {}  # installation -> repositories it may use
        self.repos: dict[str, FakeRepo] = {}
        self.transfers: list[tuple[str, str]] = []

    @property
    def configured(self) -> bool:
        return True

    # helpers for tests
    def add_installation(self, installation_id: int, login: str, kind: str = "Organization") -> None:
        self.installations[installation_id] = InstallationInfo(login, kind)
        self.access.setdefault(installation_id, set())

    def add_repo(self, installation_id: int, full_name: str) -> None:
        self.repos[full_name] = FakeRepo(full_name)
        self.access.setdefault(installation_id, set()).add(full_name)

    def _repo(self, installation_id: int, full_name: str) -> FakeRepo:
        if full_name not in self.access.get(installation_id, set()):
            raise GitHubRefusedError("Not Found")
        return self.repos[full_name]

    # GitHubApi
    def install_url(self, state: str) -> str:
        return f"https://github.com/apps/nextnode-test/installations/new?state={state}"

    def installation(self, installation_id: int) -> InstallationInfo:
        if installation_id not in self.installations:
            raise GitHubRefusedError("Not Found")
        return self.installations[installation_id]

    def installation_repositories(self, installation_id: int) -> list[str]:
        return sorted(self.access.get(installation_id, set()))

    def create_from_template(
        self, installation_id: int, owner: str, name: str, private: bool, description: str
    ) -> RepoInfo:
        info = self.installation(installation_id)
        if info.account_type != "Organization" or info.account_login.casefold() != owner.casefold():
            raise GitHubRefusedError("Resource not accessible by integration")
        full_name = f"{owner}/{name}"
        if full_name in self.repos:
            raise GitHubRefusedError("Repository creation failed. (name already exists on this account)")
        self.add_repo(installation_id, full_name)
        self.repos[full_name].files[".github/workflows/ci.yml"] = "from the template"
        return RepoInfo(full_name, f"https://github.com/{full_name}", "main")

    def repository(self, installation_id: int, full_name: str) -> RepoInfo:
        repo = self._repo(installation_id, full_name)
        return RepoInfo(repo.full_name, f"https://github.com/{repo.full_name}", "main")

    def protect_branch(self, installation_id: int, full_name: str, branch: str, required_check: str) -> None:
        self._repo(installation_id, full_name).protected[branch] = required_check

    def put_file(self, installation_id: int, full_name: str, path: str, content: str, message: str) -> None:
        self._repo(installation_id, full_name).files[path] = content

    def set_collaborator(self, installation_id: int, full_name: str, login: str, role: RepoRole) -> None:
        self._repo(installation_id, full_name).collaborators[login] = role.value

    def remove_collaborator(self, installation_id: int, full_name: str, login: str) -> None:
        self._repo(installation_id, full_name).collaborators.pop(login, None)

    def collaborators(self, installation_id: int, full_name: str) -> dict[str, str]:
        return dict(self._repo(installation_id, full_name).collaborators)

    def transfer(self, installation_id: int, full_name: str, new_owner: str) -> None:
        self._repo(installation_id, full_name)
        self.transfers.append((full_name, new_owner))

    def verify_webhook(
        self, body: bytes, signature: str | None, delivery_id: str, event: str
    ) -> WebhookDelivery:
        return parse_delivery(self._secret, body, signature, delivery_id, event)
