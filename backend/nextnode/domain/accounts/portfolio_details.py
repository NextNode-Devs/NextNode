"""The rest of a developer's public profile: where they are, their other links,
and the experience and education they list.

Everything is as the developer entered it. NextNode never checks an employer,
school, certificate or achievement, and nothing here is labelled "verified"."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from urllib.parse import urlsplit

from nextnode.domain.accounts.profiles import clean_text
from nextnode.domain.errors import ValidationError

LOCATION_MAX = 80
PROJECT_ROLE_MAX = 60
PROJECT_DESCRIPTION_MAX = 300
EXPERIENCE_TITLE_MAX = 100
EXPERIENCE_ORGANIZATION_MAX = 100
EXPERIENCE_PERIOD_MAX = 40
EXPERIENCE_DESCRIPTION_MAX = 500
MAX_EXPERIENCE = 12


class ExperienceKind(StrEnum):
    WORK = "work"
    EDUCATION = "education"
    CERTIFICATION = "certification"
    ACHIEVEMENT = "achievement"


@dataclass(frozen=True)
class ExperienceEntry:
    """One line of a developer's experience: a job, a school, a certification or
    an achievement. ``period`` is free text ("2022 - Present") because people
    describe dates in too many ways for a strict pair of dates to help them."""

    kind: ExperienceKind
    title: str
    organization: str
    period: str
    description: str

    @classmethod
    def create(
        cls, kind: str, title: str, organization: str, period: str, description: str, field: str
    ) -> ExperienceEntry:
        """``field`` is the entry's position in the form, e.g. ``experience.0``."""
        try:
            checked_kind = ExperienceKind(kind)
        except ValueError:
            raise ValidationError(
                "Choose what kind of experience this is.",
                {f"{field}.kind": ["Choose work, education, certification or achievement."]},
            ) from None
        return cls(
            kind=checked_kind,
            title=clean_text(title, f"{field}.title", "Title", maximum=EXPERIENCE_TITLE_MAX),
            organization=clean_text(
                organization,
                f"{field}.organization",
                "Organization",
                maximum=EXPERIENCE_ORGANIZATION_MAX,
                required=False,
            ),
            period=clean_text(
                period, f"{field}.period", "Dates", maximum=EXPERIENCE_PERIOD_MAX, required=False
            ),
            description=clean_text(
                description,
                f"{field}.description",
                "Description",
                maximum=EXPERIENCE_DESCRIPTION_MAX,
                required=False,
            ),
        )


def clean_experience(entries: list[tuple[str, str, str, str, str]]) -> tuple[ExperienceEntry, ...]:
    """``entries`` holds (kind, title, organization, period, description) in display order."""
    if len(entries) > MAX_EXPERIENCE:
        raise ValidationError(
            "Too many experience entries.", {"experience": [f"Add at most {MAX_EXPERIENCE} entries."]}
        )
    return tuple(ExperienceEntry.create(*entry, field=f"experience.{i}") for i, entry in enumerate(entries))


def clean_location(value: str) -> str:
    return clean_text(value, "location", "Location", maximum=LOCATION_MAX, required=False)


def check_linkedin(url: str | None) -> str | None:
    """A LinkedIn link must point at linkedin.com, so the label beside it is honest."""
    if url is None:
        return None
    host = (urlsplit(url).hostname or "").lower()
    if host != "linkedin.com" and not host.endswith(".linkedin.com"):
        raise ValidationError(
            "LinkedIn link isn't a LinkedIn address.",
            {
                "linkedin_url": [
                    "Enter your LinkedIn profile link, e.g. https://www.linkedin.com/in/your-name."
                ]
            },
        )
    return url
