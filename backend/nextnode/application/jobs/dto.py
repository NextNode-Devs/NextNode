"""What the Jobs endpoints (NN-52) return. Dates are ``yyyy-mm-dd``; moments
are ISO 8601. ``submission`` is filled in only for the job's client and its
developer."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from nextnode.application.accounts.dto import SkillView


@dataclass(frozen=True)
class PersonView:
    account_id: int
    display_name: str


@dataclass(frozen=True)
class SubmissionView:
    filename: str
    size_bytes: int
    note: str
    submitted_at: str | None


@dataclass(frozen=True)
class JobViewer:
    """What the caller may do. Drives the buttons only; every action re-checks."""

    is_owner: bool
    is_taker: bool
    can_take: bool
    can_submit: bool
    can_approve: bool


@dataclass(frozen=True)
class JobView:
    id: int
    title: str
    description: str
    skills: list[SkillView]
    start_date: str
    due_date: str
    status: str  # open | taken | submitted | approved | expired
    client: PersonView
    taken_by: PersonView | None
    created_at: str | None
    taken_at: str | None
    submitted_at: str | None
    approved_at: str | None
    submission: SubmissionView | None
    viewer: JobViewer


@dataclass(frozen=True)
class JobFile:
    filename: str
    content_type: str
    content: bytes


@dataclass(frozen=True)
class JobCommand:
    title: str
    description: str
    skills: list[str]
    start_date: date
    due_date: date
