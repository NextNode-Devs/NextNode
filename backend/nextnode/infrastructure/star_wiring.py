"""The container's client-star wiring (NN-44, #187). Kept out of ``container.py``
for its 500-line limit; tests swap the store with ``override_container(star_store=...)``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from nextnode.application.stars.use_cases import StarDeps, Stars, StarStore
from nextnode.infrastructure.persistence.stars import DjangoStarStore


@dataclass(frozen=True, kw_only=True)
class StarWiring:
    star_store: StarStore = field(default_factory=DjangoStarStore)

    @property
    def stars(self) -> Stars:
        c: Any = self  # the Container
        return Stars(StarDeps(projects=c.projects, store=self.star_store, clock=c.clock, uow=c.uow))
