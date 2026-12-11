"""Who is in a conversation right now: typing and online (chat presence).

Nothing here is stored for long or shown to anyone outside the conversation:
"typing" is relayed to the other participants and forgotten; "online" means
the account has a signed-in socket open, kept for ``PRESENCE_TTL_SECONDS``
and refreshed each time the socket renews its token.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Protocol
from uuid import UUID

from nextnode.application.conversations.commands import load_for_participant
from nextnode.application.conversations.ports import ConversationRepository
from nextnode.application.ports import Actor, RealtimePublisher

# Clerk session tokens last about a minute and the socket renews before then,
# so a live socket refreshes well inside this; a crashed one drops out after it.
PRESENCE_TTL_SECONDS = 90

TYPING = "conversation.typing"


class PresenceStore(Protocol):
    def mark_online(self, account_id: int, connection_id: str, ttl_seconds: int) -> None: ...

    def mark_offline(self, account_id: int, connection_id: str) -> None: ...

    def online(self, account_ids: Iterable[int]) -> set[int]:
        """The accounts among these with at least one live connection."""
        ...


class TrackPresence:
    """A socket signed in (or renewed its token), or closed."""

    def __init__(self, store: PresenceStore) -> None:
        self._store = store

    def connected(self, account_id: int, connection_id: str) -> None:
        self._store.mark_online(account_id, connection_id, PRESENCE_TTL_SECONDS)

    def disconnected(self, account_id: int, connection_id: str) -> None:
        self._store.mark_offline(account_id, connection_id)


class ShowTyping:
    """Tells the conversation's other participants that the actor is typing.
    Closed conversations take no messages, so nobody is typing in them."""

    def __init__(self, conversations: ConversationRepository, realtime: RealtimePublisher) -> None:
        self._conversations = conversations
        self._realtime = realtime

    def execute(self, actor: Actor, conversation_id: UUID) -> None:
        conversation = load_for_participant(self._conversations, actor, conversation_id)
        if not conversation.is_open:
            return
        frame = {"type": TYPING, "conversation_id": str(conversation.id), "account_id": actor.account_id}
        for person in conversation.participant_ids:
            if person != actor.account_id:
                self._realtime.publish_to_account(person, frame)


class WhoIsOnline:
    """Which of a conversation's other participants are online, for its participants only."""

    def __init__(self, conversations: ConversationRepository, store: PresenceStore) -> None:
        self._conversations = conversations
        self._store = store

    def execute(self, actor: Actor, conversation_id: UUID) -> list[int]:
        conversation = load_for_participant(self._conversations, actor, conversation_id)
        others = [p for p in conversation.participant_ids if p != actor.account_id]
        return sorted(self._store.online(others))
