"""NN-52 (#195): Jobs end to end, with real PostgreSQL, real local storage in a
temporary folder and a clock the tests move. "Today" is Toronto's date."""

from datetime import UTC, datetime, timedelta

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from nextnode.domain.projects import UploadLimits
from nextnode.infrastructure.container import override_container
from nextnode.infrastructure.persistence.job_models import JobModel
from nextnode.infrastructure.persistence.models import AccountModel
from nextnode.infrastructure.storage.local import LocalPrivateStorage
from tests.test_jobs_domain import zip_of

pytestmark = pytest.mark.django_db

T0 = datetime(2026, 12, 7, 15, 0, tzinfo=UTC)  # 10:00 a.m. in Toronto
CODE = zip_of({"app/main.py": "print('fixed')"})
JOB = {
    "title": "Fix the checkout bug",
    "description": "The pay button fails on Safari.",
    "skills": ["Django", "JavaScript"],
    "start_date": "2026-12-07",
    "due_date": "2026-12-20",
}


class Clock:
    def __init__(self) -> None:
        self.at = T0

    def now(self) -> datetime:
        return self.at


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture(autouse=True)
def container(verifier, tmp_path, clock):
    with override_container(
        token_verifier=verifier,
        file_storage=LocalPrivateStorage(tmp_path),
        upload_limits=UploadLimits(max_bytes=2048, max_files_per_project=10),
        clock=clock,
    ):
        yield


@pytest.fixture
def auth(make_token):
    return lambda sub: {"HTTP_AUTHORIZATION": f"Bearer {make_token(sub=sub)}"}


@pytest.fixture
def people(api, auth):
    ids = {}
    for sub, role, name in [
        ("client_grace", "client", "Grace"),
        ("client_other", "client", "Other"),
        ("dev_ada", "developer", "Ada"),
        ("dev_linus", "developer", "Linus"),
    ]:
        body: dict = {"role": role, "display_name": name}
        body[role] = (
            {"company_name": "Acme", "industry": "Retail"}
            if role == "client"
            else {"headline": "Dev", "skills": ["Python"]}
        )
        ids[sub] = api.post("/api/onboarding/", data=body, format="json", **auth(sub)).json()["data"]["id"]
    return ids


def post_job(api, auth, sub="client_grace", **changes):
    return api.post("/api/jobs/", data={**JOB, **changes}, format="json", **auth(sub))


def submit(api, auth, job_id, sub="dev_ada", name="code.zip", content=CODE, note="Fixed in app/main.py"):
    file = SimpleUploadedFile(name, content, content_type="application/zip")
    data = {"file": file, "note": note}
    return api.post(f"/api/jobs/{job_id}/submission/", data, format="multipart", **auth(sub))


def feed(api, auth, sub="dev_linus"):
    return [job["id"] for job in api.get("/api/jobs/", **auth(sub)).json()["data"]]


def test_a_client_posts_a_developer_takes_submits_and_the_client_approves(api, auth, people, tmp_path):
    made = post_job(api, auth)
    assert made.status_code == 201, made.json()
    job = made.json()["data"]
    assert (job["status"], job["client"]["display_name"]) == ("open", "Grace")
    assert [s["label"] for s in job["skills"]] == ["Django", "JavaScript"]
    assert job["viewer"] == {
        "is_owner": True,
        "is_taker": False,
        "can_take": False,
        "can_submit": False,
        "can_approve": False,
    }
    job_id = job["id"]

    # Every developer sees it in the feed; Ada takes it, and it leaves everyone's feed.
    assert job_id in feed(api, auth, "dev_ada") and job_id in feed(api, auth, "dev_linus")
    assert api.get(f"/api/jobs/{job_id}/", **auth("dev_ada")).json()["data"]["viewer"]["can_take"] is True
    taken = api.post(f"/api/jobs/{job_id}/take/", **auth("dev_ada"))
    assert taken.status_code == 200, taken.json()
    assert (taken.json()["data"]["status"], taken.json()["data"]["taken_by"]["display_name"]) == (
        "taken",
        "Ada",
    )
    assert job_id not in feed(api, auth, "dev_linus")
    assert api.get(f"/api/jobs/{job_id}/", **auth("dev_linus")).status_code == 404
    assert [j["id"] for j in api.get("/api/jobs/taken/", **auth("dev_ada")).json()["data"]] == [job_id]

    # Ada submits one ZIP; it's stored under a generated key.
    sent = submit(api, auth, job_id)
    assert sent.status_code == 201, sent.json()
    assert sent.json()["data"]["status"] == "submitted"
    assert sent.json()["data"]["submission"]["filename"] == "code.zip"
    stored = [p.name for p in tmp_path.rglob("*") if p.is_file()]
    assert len(stored) == 1 and stored[0] != "code.zip"

    # The client sees the work, downloads it and approves; nobody else can download it.
    shown = api.get(f"/api/jobs/{job_id}/", **auth("client_grace")).json()["data"]
    assert (shown["status"], shown["submission"]["note"]) == ("submitted", "Fixed in app/main.py")
    assert shown["viewer"]["can_approve"] is True
    download = api.get(f"/api/jobs/{job_id}/submission/file/", **auth("client_grace"))
    assert download.status_code == 200 and download.content == CODE
    assert download["Content-Type"] == "application/zip"
    assert download["Content-Disposition"].startswith("attachment;")
    assert api.get(f"/api/jobs/{job_id}/submission/file/", **auth("dev_ada")).status_code == 200
    for sub in ("dev_linus", "client_other"):
        assert api.get(f"/api/jobs/{job_id}/submission/file/", **auth(sub)).status_code == 404

    approved = api.post(f"/api/jobs/{job_id}/approve/", **auth("client_grace"))
    assert approved.status_code == 200 and approved.json()["data"]["status"] == "approved"
    again = api.post(f"/api/jobs/{job_id}/approve/", **auth("client_grace"))
    assert again.status_code == 409 and "already approved" in again.json()["error"]["message"]


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"start_date": "2026-12-06"}, "start_date"),  # yesterday in Toronto
        ({"due_date": "2026-12-06"}, "due_date"),  # before the start
        ({"start_date": "2027-01-31", "due_date": "2027-03-01"}, "due_date"),  # over a month
        ({"skills": []}, "skills"),
        ({"title": ""}, "title"),
    ],
)
def test_the_api_checks_the_dates_and_fields_again(api, auth, people, changes, field):
    refused = post_job(api, auth, **changes)
    assert refused.status_code == 400, refused.json()
    assert field in refused.json()["error"]["fields"]
    assert not JobModel.objects.exists()


def test_today_is_toronto_s_date_not_utc_s(api, auth, people, clock):
    clock.at = datetime(2026, 12, 8, 3, 0, tzinfo=UTC)  # Dec 8 in UTC, still 10 p.m. Dec 7 in Toronto
    assert post_job(api, auth).status_code == 201


def test_an_expired_job_leaves_the_feed_but_its_client_still_sees_it(api, auth, people, clock):
    job_id = post_job(api, auth, due_date="2026-12-10").json()["data"]["id"]
    clock.at = T0 + timedelta(days=3)  # Dec 10: the due date itself still counts
    assert job_id in feed(api, auth)
    clock.at = T0 + timedelta(days=4)  # Dec 11
    assert job_id not in feed(api, auth)
    assert api.get(f"/api/jobs/{job_id}/", **auth("dev_ada")).status_code == 404
    assert api.post(f"/api/jobs/{job_id}/take/", **auth("dev_ada")).status_code == 404
    mine = api.get("/api/jobs/", **auth("client_grace")).json()["data"]
    assert [(j["id"], j["status"]) for j in mine] == [(job_id, "expired")]


def test_who_may_do_what(api, auth, people):
    assert post_job(api, auth, "dev_ada").status_code == 403  # only clients post
    job_id = post_job(api, auth).json()["data"]["id"]
    assert api.post(f"/api/jobs/{job_id}/take/", **auth("client_grace")).status_code == 403  # only developers
    assert api.post(f"/api/jobs/{job_id}/take/", **auth("client_other")).status_code == 403
    assert api.get("/api/jobs/", **auth("client_other")).json()["data"] == []  # clients see only their own
    assert api.get("/api/jobs/taken/", **auth("client_grace")).status_code == 403
    assert submit(api, auth, job_id).status_code == 403  # nobody has taken it yet
    assert api.post(f"/api/jobs/{job_id}/approve/", **auth("client_other")).status_code == 404  # not theirs
    assert api.get("/api/jobs/").status_code == 401
    assert api.get(f"/api/jobs/{job_id}/").status_code == 401

    api.post(f"/api/jobs/{job_id}/take/", **auth("dev_ada"))
    assert (
        api.post(f"/api/jobs/{job_id}/take/", **auth("dev_linus")).status_code == 404
    )  # one developer per job
    assert submit(api, auth, job_id, "dev_linus").status_code == 404
    assert JobModel.objects.get(pk=job_id).taken_by_id == people["dev_ada"]
    assert (
        api.post(f"/api/jobs/{job_id}/approve/", **auth("client_grace")).status_code == 409
    )  # nothing to approve


@pytest.mark.parametrize(
    ("name", "content", "words"),
    [
        ("notes.txt", b"hello", ".zip file"),
        ("code.zip", b"MZ\x90\x00 really an exe", "isn't a real ZIP"),
        ("code.zip", zip_of({"empty/": ""}), "no files"),
        ("code.zip", b"PK\x03\x04" + b"x" * 3000, "at most"),
    ],
)
def test_bad_files_are_refused_and_the_job_stays_taken(api, auth, people, name, content, words):
    job_id = post_job(api, auth).json()["data"]["id"]
    api.post(f"/api/jobs/{job_id}/take/", **auth("dev_ada"))
    refused = submit(api, auth, job_id, name=name, content=content)
    assert refused.status_code == 400, refused.json()
    assert words in refused.json()["error"]["fields"]["file"][0]
    assert JobModel.objects.get(pk=job_id).state == "taken"
    assert submit(api, auth, job_id).status_code == 201  # a good file still goes through


def test_a_deactivated_clients_jobs_are_hidden_from_developers(api, auth, people):
    job_id = post_job(api, auth).json()["data"]["id"]
    AccountModel.objects.filter(pk=people["client_grace"]).update(status="inactive")
    assert job_id not in feed(api, auth)
    assert api.get(f"/api/jobs/{job_id}/", **auth("dev_ada")).status_code == 404
