"""NN-52 (#195): the job's rules without a database: dates, states, the ZIP check."""

import io
import zipfile
from datetime import UTC, date, datetime

import pytest

from nextnode.domain.errors import ForbiddenError, InvalidStateTransitionError, ValidationError
from nextnode.domain.jobs import Job, JobStatus, JobUnavailableError, check_code_archive, one_month_after

TODAY = date(2026, 12, 7)
AT = datetime(2026, 12, 7, 15, 0, tzinfo=UTC)
CLIENT, ADA, LINUS = 1, 2, 3


def job(start=TODAY, due=date(2026, 12, 20), **changes) -> Job:
    fields = {"title": "Fix checkout", "description": "The pay button fails.", "skills": ["Django"]}
    return Job.create(CLIENT, **{**fields, **changes}, start_date=start, due_date=due, today=TODAY)


@pytest.mark.parametrize(
    ("start", "expected"),
    [
        (date(2026, 12, 7), date(2027, 1, 7)),
        (date(2027, 1, 31), date(2027, 2, 28)),  # a shorter month: its last day
        (date(2028, 1, 31), date(2028, 2, 29)),  # leap year
        (date(2027, 3, 31), date(2027, 4, 30)),
        (date(2027, 12, 15), date(2028, 1, 15)),  # into the next year
    ],
)
def test_one_calendar_month_later(start, expected):
    assert one_month_after(start) == expected


def test_a_job_may_start_today_and_last_exactly_one_month():
    made = job(TODAY, date(2027, 1, 7))
    assert made.status(TODAY) is JobStatus.OPEN


@pytest.mark.parametrize(
    ("start", "due", "field", "words"),
    [
        (date(2026, 12, 6), date(2026, 12, 20), "start_date", "past"),
        (date(2026, 12, 10), date(2026, 12, 9), "due_date", "before the start"),
        (TODAY, date(2027, 1, 8), "due_date", "at most one month"),
        (date(2027, 1, 31), date(2027, 3, 1), "due_date", "2027-02-28"),
    ],
)
def test_no_past_dates_and_at_most_one_month(start, due, field, words):
    with pytest.raises(ValidationError) as caught:
        job(start, due)
    assert list(caught.value.fields) == [field]
    assert words in caught.value.fields[field][0]


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"title": "  "}, "title"),
        ({"description": ""}, "description"),
        ({"skills": []}, "skills"),
        ({"title": "x" * 101}, "title"),
    ],
)
def test_every_field_is_checked(changes, field):
    with pytest.raises(ValidationError) as caught:
        job(**changes)
    assert field in caught.value.fields


def test_an_open_job_expires_the_day_after_its_due_date_and_cant_be_taken():
    made = job(due=date(2026, 12, 10))
    assert made.status(date(2026, 12, 10)) is JobStatus.OPEN
    assert made.status(date(2026, 12, 11)) is JobStatus.EXPIRED
    with pytest.raises(JobUnavailableError, match="due date has passed"):
        made.take(ADA, date(2026, 12, 11), AT)


def test_open_taken_submitted_approved():
    taken = job().take(ADA, TODAY, AT)
    assert (taken.status(TODAY), taken.taken_by_account_id) == (JobStatus.TAKEN, ADA)
    # Only open jobs expire: a taken job past its due date is still the developer's.
    assert taken.status(date(2027, 2, 1)) is JobStatus.TAKEN
    submitted = taken.submit(ADA, AT)
    assert submitted.status(TODAY) is JobStatus.SUBMITTED
    approved = submitted.approve(CLIENT, AT)
    assert approved.status(TODAY) is JobStatus.APPROVED


def test_one_developer_per_job():
    taken = job().take(ADA, TODAY, AT)
    with pytest.raises(JobUnavailableError, match="already taken"):
        taken.take(LINUS, TODAY, AT)


def test_nobody_takes_their_own_job():
    with pytest.raises(ForbiddenError, match="your own job"):
        job().take(CLIENT, TODAY, AT)


def test_only_the_taker_submits_and_only_the_client_approves():
    taken = job().take(ADA, TODAY, AT)
    with pytest.raises(ForbiddenError):
        taken.submit(LINUS, AT)
    with pytest.raises(InvalidStateTransitionError, match="no submitted work"):
        taken.approve(CLIENT, AT)
    submitted = taken.submit(ADA, AT)
    with pytest.raises(InvalidStateTransitionError):
        submitted.submit(ADA, AT)
    with pytest.raises(ForbiddenError):
        submitted.approve(LINUS, AT)
    with pytest.raises(InvalidStateTransitionError, match="already approved"):
        submitted.approve(CLIENT, AT).approve(CLIENT, AT)


def zip_of(files: dict[str, str]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, text in files.items():
            archive.writestr(name, text)
    return buffer.getvalue()


def test_a_real_zip_with_files_is_accepted():
    check_code_archive("code.ZIP", zip_of({"app/main.py": "print('hi')"}))


@pytest.mark.parametrize(
    ("name", "content", "words"),
    [
        ("code.rar", b"Rar!", ".zip file"),
        ("code", b"PK\x03\x04", ".zip file"),
        ("code.zip", b"", "empty"),
        ("code.zip", b"MZ\x90\x00 an exe", "isn't a real ZIP"),
        ("code.zip", b"PK\x03\x04 broken", "damaged"),
        ("code.zip", zip_of({"folder/": ""}), "no files"),
    ],
)
def test_anything_else_is_refused_on_the_file_field(name, content, words):
    with pytest.raises(ValidationError) as caught:
        check_code_archive(name, content)
    assert words in caught.value.fields["file"][0]
