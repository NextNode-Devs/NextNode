"""Portfolio share links (Q4): a developer shares a read-only copy of their
portfolio with anyone, signed in or not.

- Only the developer makes one, for their own portfolio.
- A developer has **one live link** at a time: a new link, or Revoke, stops the old one.
- A link has no expiry; it works until the developer revokes or replaces it.
- The token is the only secret: 256 random bits, never derived from the account,
  so a link can't be guessed from someone's id or name.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime

MIN_TOKEN_LENGTH = 43  # secrets.token_urlsafe(32): 256 random bits
MAX_TOKEN_LENGTH = 64  # the column's width


def looks_like_token(value: str) -> bool:
    """Cheap shape check, so obviously wrong tokens never reach the database."""
    return MIN_TOKEN_LENGTH <= len(value) <= MAX_TOKEN_LENGTH


@dataclass(frozen=True)
class PortfolioShareLink:
    account_id: int
    token: str
    created_at: datetime
    revoked_at: datetime | None = None
    id: int | None = None

    @classmethod
    def create(cls, account_id: int, token: str, at: datetime) -> PortfolioShareLink:
        if not looks_like_token(token):
            raise ValueError("A share token must hold at least 256 random bits.")
        return cls(account_id, token, at)

    @property
    def is_live(self) -> bool:
        return self.revoked_at is None

    def revoke(self, at: datetime) -> PortfolioShareLink:
        """Stops a live link; an already stopped link stays as it is."""
        if self.revoked_at is not None:
            return self
        return replace(self, revoked_at=at)
