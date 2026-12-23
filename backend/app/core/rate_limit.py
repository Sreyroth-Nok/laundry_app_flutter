"""A small sliding-window rate limiter kept in memory (PRD 8.2).

"At most N attempts per key in the last W seconds." Each key (e.g. "login-fail:+85512345678")
keeps the times of its recent attempts; anything older than the window is dropped.

Limitation: the counts live in this server process. With several processes or servers,
each keeps its own counts, so move this to Redis before scaling out. For the MVP
(one uvicorn process) it is exact.
"""

import math
import threading
import time
from collections import defaultdict, deque
from collections.abc import Callable

from app.core.errors import AppError


class SlidingWindowLimiter:
    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()  # FastAPI runs sync routes in a thread pool

    def _prune(self, key: str, window: float, now: float) -> deque[float]:
        hits = self._hits[key]
        while hits and hits[0] <= now - window:
            hits.popleft()
        return hits

    def retry_after(self, key: str, limit: int, window: float) -> int | None:
        """Seconds until one more attempt is allowed, or None if allowed now."""
        with self._lock:
            now = self._clock()
            hits = self._prune(key, window, now)
            if len(hits) < limit:
                return None
            return max(1, math.ceil(hits[0] + window - now))

    def add(self, key: str, window: float) -> None:
        with self._lock:
            now = self._clock()
            self._prune(key, window, now).append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = SlidingWindowLimiter()


def ensure_allowed(key: str, limit: int, window_seconds: float) -> None:
    """Raise 429 if the key is over its limit (does not count this attempt)."""
    wait = limiter.retry_after(key, limit, window_seconds)
    if wait is not None:
        minutes = math.ceil(wait / 60)
        raise AppError(
            429,
            "RATE_LIMITED",
            f"Too many attempts. Try again in {wait} seconds." if wait < 120 else f"Too many attempts. Try again in {minutes} minutes.",
            headers={"Retry-After": str(wait)},
        )


def hit(key: str, limit: int, window_seconds: float) -> None:
    """Check the limit, then count this attempt."""
    ensure_allowed(key, limit, window_seconds)
    limiter.add(key, window_seconds)
