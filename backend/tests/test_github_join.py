"""#199 follow-up: every developer on the team gets a GitHub invitation, and anyone
who missed it (joined later, it expired, they added their GitHub username afterwards,
or the owner's settings refuse outside collaborators) can join or request access."""

import pytest

from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.github.fake import FakeGitHub
from nextnode.infrastructure.persistence.models import DeveloperProfileModel
from nextnode.infrastructure.persistence.repo_models import RepoAuditModel
from tests.test_github_app import SECRET, Recorder, hook, install, page
from tests.test_github_app import people as people
from tests.test_github_app import project as project

REPO = "acme-org/booking"


@pytest.fixture
def github() -> FakeGitHub:
    return FakeGitHub(SECRET)


@pytest.fixture
def sent() -> Recorder:
    return Recorder()


@pytest.fixture
def auth(make_token, verifier, github, sent):
    with override_container(token_verifier=verifier, github=github, notifications=sent):
        yield lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


@pytest.fixture
def repo(api, auth, github, project, django_capture_on_commit_callbacks):
    install(api, auth, github, project)
    with django_capture_on_commit_callbacks(execute=True):
        made = api.post(
            f"/api/projects/{project}/repository/", {"name": "booking"}, format="json", **auth("user_lead")
        )
    assert made.status_code == 201, made.json()
    return github.repos[REPO]


def accept_nda(api, auth, project, sub, capture):
    with capture(execute=True):
        assert api.post(f"/api/projects/{project}/repository/nda/", **auth(sub)).status_code == 200


def join(api, auth, project, sub):
    return api.post(f"/api/projects/{project}/repository/join/", **auth(sub))


def member_event(api, action: str, login: str, delivery: str):
    payload = {"action": action, "member": {"login": login}, "repository": {"full_name": REPO}}
    return hook(api, "member", payload, delivery)


@pytest.mark.django_db
def test_the_team_hears_the_repository_is_ready_and_each_invitation_is_tracked_until_github_confirms(
    api,
    auth,
    github,
    project,
    repo,
    sent,
    django_capture_on_commit_callbacks,
):
    told = {n.kind for n in sent.sent}
    assert "repo_ready" in told  # everyone on the team: accept the NDA to get the invitation

    accept_nda(api, auth, project, "user_dev0", django_capture_on_commit_callbacks)
    assert repo.collaborators["dev0-gh"] == "push"
    data = page(api, auth, project, "user_dev0")
    assert data["my_access_state"] == "invited"
    assert data["invitation_url"] == f"https://github.com/{REPO}/invitations"
    assert "join_repository" in data["actions"]  # until GitHub confirms, they can send it again

    github.accept_invitation(REPO, "dev0-gh")
    assert member_event(api, "added", "dev0-gh", "m-1").json()["data"]["result"] == "joined"
    data = page(api, auth, project, "user_dev0")
    assert data["my_access_state"] == "joined"
    assert "join_repository" not in data["actions"]
    assert RepoAuditModel.objects.filter(project_id=project, action="access_joined").exists()


@pytest.mark.django_db
def test_a_member_who_missed_the_invitation_joins_with_one_click(
    api,
    auth,
    github,
    project,
    repo,
    people,
    django_capture_on_commit_callbacks,
):
    # The invitation expired (GitHub's last 7 days): joining sends a fresh one.
    accept_nda(api, auth, project, "user_dev1", django_capture_on_commit_callbacks)
    github.expire_invitation(REPO, "dev1-gh")
    assert "dev1-gh" not in repo.collaborators
    response = join(api, auth, project, "user_dev1")
    assert response.status_code == 200, response.json()
    assert response.json()["data"]["result"] == "invited"
    assert repo.collaborators["dev1-gh"] == "push"

    # No GitHub username when they accepted the NDA: once it's added, they can join.
    accept_nda(api, auth, project, "user_dev3", django_capture_on_commit_callbacks)
    assert "join_repository" not in page(api, auth, project, "user_dev3")["actions"]
    DeveloperProfileModel.objects.filter(account_id=people["dev3"]).update(github_username="dev3-gh")
    assert "join_repository" in page(api, auth, project, "user_dev3")["actions"]
    assert join(api, auth, project, "user_dev3").json()["data"]["result"] == "invited"

    # Removed on GitHub by hand while still on the team: NextNode invites them again.
    github.accept_invitation(REPO, "dev1-gh")
    github.remove_collaborator(77, REPO, "dev1-gh")
    with django_capture_on_commit_callbacks(execute=True):
        member_event(api, "removed", "dev1-gh", "m-2")
    assert repo.collaborators["dev1-gh"] == "push"


@pytest.mark.django_db
def test_when_github_refuses_the_admin_and_client_are_asked_once_and_hand_added_access_counts(
    api,
    auth,
    github,
    project,
    repo,
    sent,
    people,
    django_capture_on_commit_callbacks,
):
    github.refuse_invites = True  # the owner's settings forbid outside collaborators
    accept_nda(api, auth, project, "user_dev0", django_capture_on_commit_callbacks)
    data = page(api, auth, project, "user_dev0")
    assert data["my_access_state"] == "requested"
    assert "join_repository" in data["actions"]
    asked = [n for n in sent.sent if n.kind == "repo_access_requested"]
    assert {n.recipient_account_id for n in asked} == {people["client"], people["lead"]}

    assert join(api, auth, project, "user_dev0").json()["data"]["result"] == "requested"
    assert len([n for n in sent.sent if n.kind == "repo_access_requested"]) == 2  # not asked twice

    github.refuse_invites = False
    github.accept_invitation(REPO, "dev0-gh")  # the admin added them on GitHub
    github.repos[REPO].collaborators["dev0-gh"] = "push"
    assert member_event(api, "added", "dev0-gh", "m-3").json()["data"]["result"] == "joined"
    assert page(api, auth, project, "user_dev0")["my_access_state"] == "joined"


@pytest.mark.django_db
def test_only_team_developers_who_accepted_the_nda_can_join(
    api,
    auth,
    project,
    repo,
):
    assert join(api, auth, project, "user_outsider").status_code == 404
    assert join(api, auth, project, "user_client").status_code == 403
    refused = join(api, auth, project, "user_dev0")
    assert refused.status_code == 403
    assert "NDA" in refused.json()["error"]["message"]
