"""Junior spots, new talent first (A9 follow-up, #183; Team Lead, 28 Nov 2026).

A junior spot is never locked to new talent (the 15-day tag is too short to
define "junior"), but new talent comes first: while every open spot left is a
junior one and a new-talent developer is waiting, an experienced developer
can't take it. A new-talent developer who joins uses up a junior spot first.
"""

from __future__ import annotations

from dataclasses import replace

from nextnode.domain.errors import ConflictError
from nextnode.domain.projects.team import Team


class JuniorSpotReservedError(ConflictError):
    code = "JUNIOR_SPOT_RESERVED"


def ensure_new_talent_first(team: Team, joiner_is_new: bool, new_talent_waiting: int) -> None:
    standard_left = team.open_spots - team.junior_open_spots
    if joiner_is_new or standard_left > 0 or team.junior_open_spots == 0 or new_talent_waiting == 0:
        return
    who = "developer is" if new_talent_waiting == 1 else "developers are"
    raise JuniorSpotReservedError(
        f"The open spots left are for junior developers, and {new_talent_waiting} new-talent {who} waiting. "
        "Accept one of them first, or lower the number of junior spots."
    )


def use_junior_spot(before: Team, joined: Team, joiner_is_new: bool) -> Team:
    """A new-talent developer fills a junior spot, so one fewer stays marked junior."""
    if joiner_is_new and before.junior_open_spots > 0:
        return replace(joined, junior_spots=max(0, joined.junior_spots - 1))
    return joined
