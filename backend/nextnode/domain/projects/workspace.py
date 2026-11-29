"""Workspace extras (NN-53, #194; NN-15b #92, NN-41 #93): saved meeting links and
the project's updates feed. Calls happen in Zoom, Google Meet or Teams;
NextNode only stores the link. Access follows the project: its client, Team
Lead and members.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime
from urllib.parse import urlparse

from nextnode.domain.errors import ValidationError

TITLE_MAX = 80
URL_MAX = 500
BODY_MAX = 1000
WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def _refuse(field: str, message: str) -> ValidationError:
    return ValidationError(message, {field: [message]})


@dataclass(frozen=True)
class MeetingSchedule:
    """One meeting (``starts_at``), or every week on ``days`` at ``time`` (24 h "HH:MM", Toronto)."""

    kind: str  # once | weekly
    starts_at: datetime | None = None
    days: tuple[str, ...] = ()
    time: str | None = None

    @classmethod
    def create(
        cls, kind: str, starts_at: datetime | None, days: list[str] | None, time: str | None
    ) -> MeetingSchedule:
        if kind == "once":
            if starts_at is None:
                raise _refuse("schedule.starts_at", "Choose when the meeting starts.")
            return cls("once", starts_at=starts_at)
        if kind == "weekly":
            chosen = tuple(d for d in WEEKDAYS if d in set(days or []))
            if not chosen or len(chosen) != len(set(days or [])):
                raise _refuse("schedule.days", "Choose one or more days of the week.")
            if not time or not _TIME.match(time):
                raise _refuse("schedule.time", 'Use a 24-hour time such as "10:00".')
            return cls("weekly", days=chosen, time=time)
        raise _refuse("schedule.kind", 'Choose "once" or "weekly".')


@dataclass(frozen=True)
class VideoLink:
    project_id: int
    title: str
    url: str
    schedule: MeetingSchedule
    added_by_account_id: int
    created_at: datetime
    id: int | None = None

    @classmethod
    def create(
        cls, project_id: int, title: str, url: str, schedule: MeetingSchedule, by: int, at: datetime
    ) -> VideoLink:
        name = " ".join(title.split())
        if not name:
            raise _refuse("title", 'Give the meeting a name, such as "Weekly check-in".')
        if len(name) > TITLE_MAX:
            raise _refuse("title", f"Up to {TITLE_MAX} characters.")
        link = url.strip()
        parsed = urlparse(link)
        if len(link) > URL_MAX:
            raise _refuse("url", f"Use a link under {URL_MAX} characters.")
        if parsed.scheme != "https" or not parsed.netloc:
            raise _refuse("url", "Paste the full meeting link, starting with https://.")
        return cls(project_id, name, link, schedule, by, at)


@dataclass(frozen=True)
class ProjectUpdate:
    project_id: int
    author_account_id: int
    author_role: str  # client | lead | member
    body: str
    milestone_sequence: int | None  # the milestone in progress when posted; None before work starts
    created_at: datetime
    id: int | None = None

    @classmethod
    def create(
        cls, project_id: int, author: int, role: str, body: str, milestone: int | None, at: datetime
    ) -> ProjectUpdate:
        text = body.strip()
        if not text:
            raise _refuse("body", "Write the update first.")
        if len(text) > BODY_MAX:
            raise _refuse("body", f"Keep it under {BODY_MAX:,} characters.")
        return cls(project_id, author, role, text, milestone, at)
