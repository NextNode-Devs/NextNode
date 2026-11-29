"""The container's ratings wiring (A8, #182). Kept out of ``container.py`` for
its 500-line limit; ``Container`` inherits it, so tests still swap the store
with ``override_container(rating_store=...)``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from nextnode.application.ratings.ports import RatingStore
from nextnode.application.ratings.use_cases import RatingDeps, Ratings
from nextnode.infrastructure.persistence.ratings import DjangoRatingStore


@dataclass(frozen=True, kw_only=True)
class RatingWiring:
    rating_store: RatingStore = field(default_factory=DjangoRatingStore)

    @property
    def ratings(self) -> Ratings:
        c: Any = self  # the Container, which holds the shared adapters below
        return Ratings(
            RatingDeps(c.projects, self.rating_store, c.account_names, c.notifications, c.clock, c.uow)
        )
