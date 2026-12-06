"""Jobs (NN-52, #195): small paid tasks clients post and one developer takes.

- **Clients post** a job: a short title, a description, the skills it needs and
  a proposed timeline (start date and due date).
- **At most one month:** the due date is at most one calendar month after the
  start date (31 Jan → 28 or 29 Feb).
- **No past dates:** neither date can be before today. "Today" is the date in
  the display time zone, passed in by the use case.
- **States** ``Open → Taken → Submitted → Approved``. ``Expired`` is never
  stored: it is worked out from the date, for an open job past its due date.
- **One developer per job.** A client can't take a job (only developers can),
  so nobody takes their own.
"""

from __future__ import annotations

import calendar
from dataclasses import dataclass, replace
from datetime import date, datetime
from enum import StrEnum

from nextnode.domain.accounts.skills import SkillName, normalize_skills
from nextnode.domain.errors import ConflictError, ForbiddenError, InvalidStateTransitionError, ValidationError

TITLE_MAX = 100
DESCRIPTION_MAX = 2000


class JobStatus(StrEnum):
    OPEN = "open"
    TAKEN = "taken"
    SUBMITTED = "submitted"
    APPROVED = "approved"
    EXPIRED = "expired"  # worked out from the date; never stored


class JobUnavailableError(ConflictError):
    code = "JOB_UNAVAILABLE"


def one_month_after(day: date) -> date:
    """The same day next month, or that month's last day if it is shorter."""
    year, month = (day.year + 1, 1) if day.month == 12 else (day.year, day.month + 1)
    return date(year, month, min(day.day, calendar.monthrange(year, month)[1]))


def _text(value: str, field: str, label: str, maximum: int) -> str:
    text = value.strip()
    if not text:
        raise ValidationError(f"{label} is required.", {field: [f"Enter the {label.lower()}."]})
    if len(text) > maximum:
        raise ValidationError(f"{label} is too long.", {field: [f"Use at most {maximum} characters."]})
    return text


def check_timeline(start: date, due: date, today: date) -> None:
    """Raises on the field at fault. Used when posting, and only then: a job
    already posted keeps its dates as the days go by."""
    if start < today:
        message = "The start date can't be in the past."
        raise ValidationError(message, {"start_date": [message]})
    if due < start:
        message = "The due date can't be before the start date."
        raise ValidationError(message, {"due_date": [message]})
    latest = one_month_after(start)
    if due > latest:
        message = f"A job lasts at most one month: the latest due date is {latest.isoformat()}."
        raise ValidationError(message, {"due_date": [message]})


@dataclass(frozen=True)
class Job:
    client_account_id: int
    title: str
    description: str
    skills: tuple[SkillName, ...]
    start_date: date
    due_date: date
    state: JobStatus = JobStatus.OPEN  # never EXPIRED
    taken_by_account_id: int | None = None
    created_at: datetime | None = None
    taken_at: datetime | None = None
    submitted_at: datetime | None = None
    approved_at: datetime | None = None
    id: int | None = None

    @classmethod
    def create(
        cls,
        client_account_id: int,
        *,
        title: str,
        description: str,
        skills: list[str],
        start_date: date,
        due_date: date,
        today: date,
    ) -> Job:
        """Validates every field, reporting the first problem on its field."""
        cleaned_title = _text(title, "title", "Title", TITLE_MAX)
        cleaned_description = _text(description, "description", "Description", DESCRIPTION_MAX)
        cleaned_skills = tuple(normalize_skills(skills, "skills"))
        check_timeline(start_date, due_date, today)
        return cls(
            client_account_id=client_account_id,
            title=cleaned_title,
            description=cleaned_description,
            skills=cleaned_skills,
            start_date=start_date,
            due_date=due_date,
        )

    def status(self, today: date) -> JobStatus:
        if self.state is JobStatus.OPEN and today > self.due_date:
            return JobStatus.EXPIRED
        return self.state

    def take(self, developer_account_id: int, today: date, at: datetime) -> Job:
        if developer_account_id == self.client_account_id:
            raise ForbiddenError("You can't take your own job.")
        status = self.status(today)
        if status is JobStatus.EXPIRED:
            raise JobUnavailableError("This job's due date has passed, so it can't be taken.")
        if status is not JobStatus.OPEN:
            raise JobUnavailableError("Another developer has already taken this job.")
        return replace(self, state=JobStatus.TAKEN, taken_by_account_id=developer_account_id, taken_at=at)

    def ensure_taker(self, developer_account_id: int) -> None:
        if self.taken_by_account_id != developer_account_id:
            raise ForbiddenError("Only the developer who took this job can submit work for it.")

    def submit(self, developer_account_id: int, at: datetime) -> Job:
        """A taken job may be submitted after its due date: only open jobs expire."""
        self.ensure_taker(developer_account_id)
        if self.state is not JobStatus.TAKEN:
            raise InvalidStateTransitionError("You've already submitted the work for this job.")
        return replace(self, state=JobStatus.SUBMITTED, submitted_at=at)

    def approve(self, client_account_id: int, at: datetime) -> Job:
        if client_account_id != self.client_account_id:
            raise ForbiddenError("Only the client who posted this job can approve it.")
        if self.state is JobStatus.APPROVED:
            raise InvalidStateTransitionError("You've already approved this job.")
        if self.state is not JobStatus.SUBMITTED:
            raise InvalidStateTransitionError("There's no submitted work to approve yet.")
        return replace(self, state=JobStatus.APPROVED, approved_at=at)
