"""#199: project repositories through the NextNode GitHub App, end to end with
real PostgreSQL and a fake GitHub (no network). Webhooks are signed exactly as
GitHub signs them. After-commit work (the access sync) runs in the tests."""

import hashlib
import hmac
import json
from datetime import timedelta
from urllib.parse import parse_qs, urlparse

import pytest
from django.utils import timezone

from nextnode.application.ports import Notification
from nextnode.domain.repos import NDA_VERSION, JobGrant, RepoRole, desired_access, plan_changes
from nextnode.infrastructure.container import get_container, override_container
from nextnode.infrastructure.github.fake import FakeGitHub
from nextnode.infrastructure.persistence.models import (
    AccountModel,
    DeveloperProfileModel,
    ProjectModel,
    TeamModel,
)
from nextnode.infrastructure.persistence.repo_models import RepoAuditModel
from tests.conversation_fakes import make_account
from tests.test_start_gate_api import make_project

SECRET = "github-test-secret"
NOW = timezone.now()

# --- who gets which access (no database) ---------------------------------------------------------


def wanted(**over):
    base = dict(
        repo_admin_id=1,
        member_ids=[1, 2, 3],
        project_state="active",
        logins={1: "ada", 2: "bo", 3: "cy"},
        nda_accepted={1, 2, 3},
        allowed={1, 2, 3},
        job_grants=[],
        now=NOW,
    )
    return desired_access(**{**base, **over})


def test_the_admin_maintains_members_push_and_nobody_without_the_nda_a_login_or_an_active_account():
    assert wanted() == {"ada": RepoRole.MAINTAIN, "bo": RepoRole.PUSH, "cy": RepoRole.PUSH}
    assert "cy" not in wanted(nda_accepted={1, 2})
    assert "cy" not in wanted(logins={1: "ada", 2: "bo"})
    assert "cy" not in wanted(allowed={1, 2})  # deactivated or deleted


def test_archived_is_read_only_closed_is_nobody_and_job_access_ends():
    assert set(wanted(project_state="archived").values()) == {RepoRole.PULL}
    assert wanted(project_state="closed") == {}
    live = JobGrant(1, 9, "job-1", "job/1", NOW + timedelta(days=1))
    ended = JobGrant(1, 9, "job-1", "job/1", NOW - timedelta(seconds=1))
    logins = {1: "ada", 2: "bo", 3: "cy", 9: "jo"}
    assert (
        wanted(job_grants=[live], logins=logins, nda_accepted={1, 2, 3, 9}, allowed={1, 2, 3, 9})["jo"]
        is RepoRole.PUSH
    )
    assert "jo" not in wanted(
        job_grants=[ended], logins=logins, nda_accepted={1, 2, 3, 9}, allowed={1, 2, 3, 9}
    )


def test_plan_changes_adds_changes_roles_and_removes():
    changes = plan_changes(
        {"Ada": RepoRole.MAINTAIN, "bo": RepoRole.PUSH}, {"ada": RepoRole.PUSH, "old": RepoRole.PUSH}
    )
    assert [(c.login, c.role) for c in changes] == [
        ("Ada", RepoRole.MAINTAIN),
        ("bo", RepoRole.PUSH),
        ("old", None),
    ]


# --- end to end ------------------------------------------------------------------------------------


class Recorder:
    def __init__(self) -> None:
        self.sent: list[Notification] = []

    def send(self, notification: Notification) -> None:
        self.sent.append(notification)


@pytest.fixture
def github() -> FakeGitHub:
    return FakeGitHub(SECRET)


@pytest.fixture
def auth(make_token, verifier, github):
    with override_container(token_verifier=verifier, github=github, notifications=Recorder()):
        yield lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


@pytest.fixture
def people(db):
    ids = {
        "client": make_account("user_client", "Grace", "client"),
        "lead": make_account("user_lead", "Ada", "developer"),
        "outsider": make_account("user_outsider", "Edsger", "developer"),
    }
    for n in range(4):
        ids[f"dev{n}"] = make_account(f"user_dev{n}", f"Dev {n}", "developer")
    for key, login in (("lead", "ada-gh"), ("dev0", "dev0-gh"), ("dev1", "dev1-gh"), ("dev2", "dev2-gh")):
        DeveloperProfileModel.objects.filter(account_id=ids[key]).update(github_username=login)
    return ids


@pytest.fixture
def project(people) -> int:
    return make_project(people)


def install(api, auth, github, project, kind="Organization", login="acme-org", installation_id=77):
    url = api.get(f"/api/projects/{project}/repository/install-url/", **auth("user_client")).json()["data"][
        "url"
    ]
    state = parse_qs(urlparse(url).query)["state"][0]
    github.add_installation(installation_id, login, kind)
    return api.post(
        "/api/github/installations/",
        {"installation_id": installation_id, "state": state},
        format="json",
        **auth("user_client"),
    )


def page(api, auth, project, sub="user_lead"):
    response = api.get(f"/api/projects/{project}/repository/", **auth(sub))
    assert response.status_code == 200, response.json()
    return response.json()["data"]


def hook(api, event: str, payload: dict, delivery: str, secret: str = SECRET, path="/api/github/webhook/"):
    body = json.dumps(payload).encode()
    signature = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return api.post(
        path,
        data=body,
        content_type="application/json",
        HTTP_X_HUB_SIGNATURE_256=signature,
        HTTP_X_GITHUB_DELIVERY=delivery,
        HTTP_X_GITHUB_EVENT=event,
    )


@pytest.mark.django_db
def test_install_create_from_the_template_nda_then_access_in_step_with_the_team(
    api, auth, github, project, people, django_capture_on_commit_callbacks
):
    assert page(api, auth, project, "user_client")["actions"] == ["install_app"]
    assert install(api, auth, github, project).status_code == 201

    with django_capture_on_commit_callbacks(execute=True):
        made = api.post(
            f"/api/projects/{project}/repository/",
            {"name": "booking app"},
            format="json",
            **auth("user_lead"),
        )
    assert made.status_code == 201, made.json()
    repo = github.repos["acme-org/booking-app"]
    assert repo.protected == {"main": "ci"}
    assert "@ada-gh" in repo.files[".github/CODEOWNERS"]
    assert repo.collaborators == {}  # nobody before the NDA

    data = page(api, auth, project, "user_dev0")
    assert data["nda"] == {
        "version": NDA_VERSION,
        "text": "To be defined",
        "accepted": False,
        "required": True,
    }
    assert "accept_nda" in data["actions"]
    for sub in ("user_lead", "user_dev0", "user_dev1"):
        with django_capture_on_commit_callbacks(execute=True):
            assert api.post(f"/api/projects/{project}/repository/nda/", **auth(sub)).status_code == 200
    assert repo.collaborators == {"ada-gh": "maintain", "dev0-gh": "push", "dev1-gh": "push"}
    assert page(api, auth, project, "user_dev0")["my_access"] == "push"
    assert page(api, auth, project, "user_dev3")["needs_github_login"] is True  # no GitHub username

    # A deactivated account loses access at the next sync; the repository admin can run it now.
    AccountModel.objects.filter(pk=people["dev1"]).update(status="inactive")
    changes = api.post(f"/api/projects/{project}/repository/sync/", **auth("user_lead")).json()["data"][
        "changes"
    ]
    assert changes == ["dev1-gh: push -> none"]
    assert "dev1-gh" not in repo.collaborators
    assert api.post(f"/api/projects/{project}/repository/sync/", **auth("user_dev0")).status_code == 403

    actions = [
        entry["action"]
        for entry in api.get(f"/api/projects/{project}/repository/audit/", **auth("user_client")).json()[
            "data"
        ]
    ]
    assert {"app_installed", "repo_created", "nda_accepted", "access_set", "access_removed"} <= set(actions)


@pytest.mark.django_db
def test_leaving_the_team_removes_access_straight_away_and_archiving_makes_it_read_only(
    api, auth, github, project, people, django_capture_on_commit_callbacks
):
    install(api, auth, github, project)
    with django_capture_on_commit_callbacks(execute=True):
        api.post(
            f"/api/projects/{project}/repository/", {"name": "booking"}, format="json", **auth("user_lead")
        )
    for sub in ("user_lead", "user_dev0", "user_dev1"):
        with django_capture_on_commit_callbacks(execute=True):
            api.post(f"/api/projects/{project}/repository/nda/", **auth(sub))
    ProjectModel.objects.filter(pk=project).update(status="InProgress")
    TeamModel.objects.filter(project_id=project).update(status="active")
    with django_capture_on_commit_callbacks(execute=True):
        assert (
            api.post(
                f"/api/projects/{project}/team/members/{people['dev0']}/remove/", **auth("user_lead")
            ).status_code
            == 200
        )
    assert "dev0-gh" not in github.repos["acme-org/booking"].collaborators

    ProjectModel.objects.filter(pk=project).update(status="Archived")
    get_container().repos.sync.run(project)
    assert set(github.repos["acme-org/booking"].collaborators.values()) == {"pull"}


@pytest.mark.django_db
def test_install_is_checked_and_personal_accounts_connect_an_existing_repository(api, auth, github, project):
    url = api.get(f"/api/projects/{project}/repository/install-url/", **auth("user_client")).json()["data"][
        "url"
    ]
    state = parse_qs(urlparse(url).query)["state"][0]
    github.add_installation(88, "grace", "User")
    forged = api.post(
        "/api/github/installations/",
        {"installation_id": 88, "state": state + "x"},
        format="json",
        **auth("user_client"),
    )
    assert forged.status_code == 403
    assert (
        api.post(
            "/api/github/installations/",
            {"installation_id": 88, "state": state},
            format="json",
            **auth("user_lead"),
        ).status_code
        == 403
    )
    assert (
        api.post(
            "/api/github/installations/",
            {"installation_id": 99, "state": state},
            format="json",
            **auth("user_client"),
        ).status_code
        == 409
    )
    assert (
        api.post(
            "/api/github/installations/",
            {"installation_id": 88, "state": state},
            format="json",
            **auth("user_client"),
        ).status_code
        == 201
    )
    assert api.get(f"/api/projects/{project}/repository/install-url/", **auth("user_lead")).status_code == 403

    refused = api.post(
        f"/api/projects/{project}/repository/", {"name": "booking"}, format="json", **auth("user_lead")
    )
    assert refused.status_code == 409 and "personal account" in refused.json()["error"]["message"]
    assert page(api, auth, project)["actions"][0] == "connect_repository"
    not_allowed = api.post(
        f"/api/projects/{project}/repository/",
        {"full_name": "grace/booking"},
        format="json",
        **auth("user_lead"),
    )
    assert not_allowed.status_code == 400
    github.add_repo(88, "grace/booking")
    assert (
        api.post(
            f"/api/projects/{project}/repository/",
            {"full_name": "grace/booking"},
            format="json",
            **auth("user_lead"),
        ).status_code
        == 201
    )
    assert page(api, auth, project)["repository"]["created_by_nextnode"] is False
    assert (
        api.post(
            f"/api/projects/{project}/repository/", {"name": "x"}, format="json", **auth("user_dev0")
        ).status_code
        == 403
    )


@pytest.mark.django_db
def test_webhooks_reach_the_project_page_once_and_only_when_signed(api, auth, github, project):
    install(api, auth, github, project)
    api.post(f"/api/projects/{project}/repository/", {"name": "booking"}, format="json", **auth("user_lead"))
    repo = {
        "full_name": "acme-org/booking",
        "name": "booking",
        "html_url": "https://github.com/acme-org/booking",
    }
    ci = {
        "action": "completed",
        "repository": repo,
        "workflow_run": {
            "conclusion": "success",
            "head_branch": "main",
            "html_url": "https://github.com/acme-org/booking/actions/runs/1",
        },
    }
    assert hook(api, "workflow_run", ci, "d-1").json()["data"]["result"] == "recorded"
    assert hook(api, "workflow_run", ci, "d-1").json()["data"]["result"] == "duplicate"
    assert hook(api, "workflow_run", ci, "d-2", secret="wrong").status_code == 400
    # smee-client and hand-typed settings drop the slash; a POST can't be redirected, so both work.
    assert hook(api, "ping", {"zen": "hi"}, "d-no-slash", path="/api/github/webhook").status_code == 200
    merged = {
        "action": "closed",
        "repository": repo,
        "pull_request": {
            "merged": True,
            "title": "Booking flow",
            "number": 7,
            "html_url": "https://github.com/acme-org/booking/pull/7",
        },
    }
    hook(api, "pull_request", merged, "d-3")
    preview = {
        "repository": repo,
        "deployment": {"environment": "preview"},
        "deployment_status": {"state": "success", "environment_url": "https://booking-pr-7.example.app"},
    }
    hook(api, "deployment_status", preview, "d-4")
    titles = [a["title"] for a in page(api, auth, project, "user_client")["activity"]]
    assert titles == ["New preview ready to look at", "Merged: Booking flow (#7)", "Tests passing on main"]

    assert (
        hook(api, "installation", {"action": "deleted", "installation": {"id": 77}}, "d-5").json()["data"][
            "result"
        ]
        == "disconnected"
    )
    assert page(api, auth, project)["repository"]["connected"] is False


@pytest.mark.django_db
def test_the_daily_check_flags_outsiders_and_job_access_ends_on_time(
    api, auth, github, project, people, django_capture_on_commit_callbacks
):
    install(api, auth, github, project)
    api.post(f"/api/projects/{project}/repository/", {"name": "booking"}, format="json", **auth("user_lead"))
    github.repos["acme-org/booking"].collaborators["stranger"] = "push"  # added on GitHub directly
    flagged = get_container().repos.daily_check.run()
    assert flagged == {project: ["stranger"]}
    assert RepoAuditModel.objects.filter(project_id=project, action="drift_flagged").exists()

    DeveloperProfileModel.objects.filter(account_id=people["outsider"]).update(github_username="jo-gh")
    commands = get_container().repos.commands
    with django_capture_on_commit_callbacks(execute=True):
        grant = commands.grant_job_access(
            project, people["outsider"], "job-1", "job/1-fix", timezone.now() + timedelta(days=3)
        )
    with django_capture_on_commit_callbacks(execute=True):
        assert (
            api.post(f"/api/projects/{project}/repository/nda/", **auth("user_outsider")).status_code == 200
        )
    assert github.repos["acme-org/booking"].collaborators.get("jo-gh") == "push"
    with django_capture_on_commit_callbacks(execute=True):
        commands.end_job_access(project, grant.id)
    assert "jo-gh" not in github.repos["acme-org/booking"].collaborators


@pytest.mark.django_db
def test_a_developer_projects_repository_is_transferred_to_the_client_and_confirmed_by_github(
    api, auth, github, people
):
    from nextnode.domain.projects import ProjectKind

    idea = make_project(people, ProjectKind.DEVELOPER)
    assert page(api, auth, idea, "user_lead")["actions"] == ["install_app"]  # no client: the Lead installs
    url = api.get(f"/api/projects/{idea}/repository/install-url/", **auth("user_lead")).json()["data"]["url"]
    state = parse_qs(urlparse(url).query)["state"][0]
    github.add_installation(55, "ada-org", "Organization")
    assert (
        api.post(
            "/api/github/installations/",
            {"installation_id": 55, "state": state},
            format="json",
            **auth("user_lead"),
        ).status_code
        == 201
    )
    api.post(f"/api/projects/{idea}/repository/", {"name": "habits"}, format="json", **auth("user_lead"))
    wrong = api.post(
        f"/api/projects/{idea}/repository/transfer/",
        {"new_owner": "grace", "confirm": "nope"},
        format="json",
        **auth("user_lead"),
    )
    assert wrong.status_code == 403  # type the project name to confirm
    done = api.post(
        f"/api/projects/{idea}/repository/transfer/",
        {"new_owner": "grace", "confirm": "booking app"},
        format="json",
        **auth("user_lead"),
    )
    assert done.status_code == 200, done.json()
    assert github.transfers == [("ada-org/habits", "grace")]
    payload = {
        "action": "transferred",
        "changes": {"owner": {"from": {"organization": {"login": "ada-org"}}}},
        "repository": {
            "full_name": "grace/habits",
            "name": "habits",
            "html_url": "https://github.com/grace/habits",
        },
    }
    assert hook(api, "repository", payload, "t-1").json()["data"]["result"] == "transferred"
    repo = page(api, auth, idea)["repository"]
    assert (repo["full_name"], repo["transfer_to"]) == ("grace/habits", None)


# --- the real GitHub client (no network) -----------------------------------------------------------


def test_the_real_client_signs_its_app_token_and_refuses_bad_webhooks():
    import jwt
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa

    from nextnode.application.repos.ports import GitHubUnavailableError, InvalidGitHubWebhookError
    from nextnode.infrastructure.github.client import GitHubAppClient

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    ).decode()
    client = GitHubAppClient(
        "123", "nextnode-projects", pem, SECRET, "NextNode-Devs/nextnode-project-template"
    )
    claims = jwt.decode(client._app_jwt(), key.public_key(), algorithms=["RS256"])
    assert claims["iss"] == "123" and claims["exp"] - claims["iat"] <= 600  # GitHub allows at most 10 minutes
    assert client.install_url("abc").startswith(
        "https://github.com/apps/nextnode-projects/installations/new?state=abc"
    )

    body = b'{"action": "opened"}'
    good = "sha256=" + hmac.new(SECRET.encode(), body, hashlib.sha256).hexdigest()
    assert client.verify_webhook(body, good, "d-1", "pull_request").payload == {"action": "opened"}
    for signature in (None, "sha256=00", good.replace("a", "b")):
        with pytest.raises(InvalidGitHubWebhookError):
            client.verify_webhook(body, signature, "d-1", "pull_request")

    insecure = GitHubAppClient("123", "slug", pem, SECRET, "t/t", api_url="http://example.com")
    with pytest.raises(GitHubUnavailableError):
        insecure.installation(1)


def test_the_real_client_waits_for_github_to_copy_the_template_before_writing_to_it():
    from nextnode.application.repos.ports import GitHubRefusedError
    from nextnode.infrastructure.github.client import GitHubAppClient

    slept: list[float] = []
    client = GitHubAppClient("1", "slug", "unused-key", SECRET, "NextNode-Devs/tpl", sleep=slept.append)
    calls: list[str] = []
    copied_after = 3  # GitHub answers "Branch not found" twice, then the template is there

    def fake_call(method, path, body=None, **_):
        calls.append(f"{method} {path}")
        if method == "POST":
            return {"full_name": "acme/app", "html_url": "https://x.test/acme/app", "default_branch": "main"}
        if len([c for c in calls if c.startswith("GET")]) < copied_after:
            raise GitHubRefusedError("Branch not found")
        return {"name": "main"}

    client._call = fake_call
    info = client.create_from_template(7, "acme", "app", True, "An app")
    assert info.full_name == "acme/app"
    assert calls == ["POST /repos/NextNode-Devs/tpl/generate"] + ["GET /repos/acme/app/branches/main"] * 3
    assert slept == [1, 1]
