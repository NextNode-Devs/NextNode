"""The container's chat-presence wiring (typing, online). Kept out of
``container.py`` for its 500-line limit; ``Container`` inherits it, so tests
swap the store with ``override_container(presence_store=...)``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from nextnode.application.conversations.live import PresenceStore, ShowTyping, TrackPresence, WhoIsOnline
from nextnode.infrastructure.realtime.presence import default_presence_store


@dataclass(frozen=True, kw_only=True)
class LiveChatWiring:
    presence_store: PresenceStore = field(default_factory=default_presence_store)

    @property
    def track_presence(self) -> TrackPresence:
        return TrackPresence(self.presence_store)

    @property
    def show_typing(self) -> ShowTyping:
        c: Any = self  # the Container, which holds the shared adapters below
        return ShowTyping(c.conversations, c.realtime)

    @property
    def who_is_online(self) -> WhoIsOnline:
        c: Any = self
        return WhoIsOnline(c.conversations, self.presence_store)
