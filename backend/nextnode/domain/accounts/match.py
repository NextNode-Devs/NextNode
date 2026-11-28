"""Rule-based developer matching (A6, #180; NN-33 #91; stakeholder Q4).

The same rule as ``scoreMatch`` in ``frontend/src/entities/developer/model/match.ts``,
now worked out on the server. No AI: one point for each of the project's
required skills (its tech stack) the developer has, and one for being
available, out of (required skills + 1), as a whole percentage. It always
says why, in one plain sentence. Suggestions are suggestions only: the Team
Lead always chooses.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from nextnode.domain.accounts.skills import SkillName

SUGGESTION_LIMIT = 3  # the "Suggested for your team" panel


@dataclass(frozen=True)
class MatchScore:
    score: int  # 0-100
    required_count: int
    matched_skills: tuple[SkillName, ...]
    missing_skills: tuple[SkillName, ...]  # what they could learn
    is_available: bool
    reason: str


def _key(skill: SkillName) -> str:
    return skill.key.strip().casefold()


def match_reason(matched: int, required: int, available: bool) -> str:
    """ "4 of 5 required skills, available now"."""
    if required == 0:
        skills = "No required skills listed"
    else:
        skills = f"{matched} of {required} required {'skill' if required == 1 else 'skills'}"
    return f"{skills}, {'available now' if available else 'not available right now'}"


def score_match(
    required: tuple[SkillName, ...], skills: tuple[SkillName, ...], is_available: bool
) -> MatchScore:
    theirs = {_key(skill) for skill in skills}
    # The same skill listed twice counts once: first position, last spelling, like the browser's Map.
    unique = list({_key(skill): skill for skill in required}.values())
    matched = tuple(skill for skill in unique if _key(skill) in theirs)
    missing = tuple(skill for skill in unique if _key(skill) not in theirs)
    points = len(matched) + (1 if is_available else 0)
    # JavaScript's Math.round (halves round up), so the server and the browser agree.
    score = math.floor(100 * points / (len(unique) + 1) + 0.5)
    return MatchScore(
        score,
        len(unique),
        matched,
        missing,
        is_available,
        match_reason(len(matched), len(unique), is_available),
    )


def rank_key(score: MatchScore, display_name: str, account_id: int) -> tuple:
    """Best first: score, then more required skills, then name, then id, so the order is stable."""
    return (-score.score, -len(score.matched_skills), display_name, account_id)
