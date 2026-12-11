"""Where "online" is kept (chat presence). One Redis hash per account, a field
per open socket holding when it lapses, so every backend process sees the same
answer; an in-process dict when the channel layer is in memory (tests, and a
single dev process)."""

from __future__ import annotations

import time
from collections.abc import Callable, Iterable
from threading import Lock

from django.conf import settings

KEY = "presence:{}"


class InMemoryPresenceStore:
    def __init__(self, now: Callable[[], float] = time.monotonic) -> None:
        self._now = now
        self._until: dict[int, dict[str, float]] = {}
        self._lock = Lock()

    def mark_online(self, account_id: int, connection_id: str, ttl_seconds: int) -> None:
        with self._lock:
            self._until.setdefault(account_id, {})[connection_id] = self._now() + ttl_seconds

    def mark_offline(self, account_id: int, connection_id: str) -> None:
        with self._lock:
            self._until.get(account_id, {}).pop(connection_id, None)

    def online(self, account_ids: Iterable[int]) -> set[int]:
        now = self._now()
        with self._lock:
            return {a for a in account_ids if any(t > now for t in self._until.get(a, {}).values())}


class RedisPresenceStore:
    def __init__(self, url: str) -> None:
        import redis  # installed with channels_redis

        self._redis = redis.Redis.from_url(url, socket_timeout=2)

    def mark_online(self, account_id: int, connection_id: str, ttl_seconds: int) -> None:
        key = KEY.format(account_id)
        pipe = self._redis.pipeline()
        pipe.hset(key, connection_id, time.time() + ttl_seconds)
        pipe.expire(key, ttl_seconds)
        pipe.execute()

    def mark_offline(self, account_id: int, connection_id: str) -> None:
        self._redis.hdel(KEY.format(account_id), connection_id)

    def online(self, account_ids: Iterable[int]) -> set[int]:
        ids = list(account_ids)
        pipe = self._redis.pipeline()
        for account_id in ids:
            pipe.hvals(KEY.format(account_id))
        now = time.time()
        rows = zip(ids, pipe.execute(), strict=True)
        return {a for a, values in rows if any(float(v) > now for v in values)}


def default_presence_store() -> InMemoryPresenceStore | RedisPresenceStore:
    layer = settings.CHANNEL_LAYERS["default"]
    if "Redis" in layer["BACKEND"]:
        return RedisPresenceStore(layer["CONFIG"]["hosts"][0]["address"])
    return InMemoryPresenceStore()
