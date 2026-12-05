"""Limite de tentativas de login, contra ataques de força bruta.

Guarda as falhas recentes em memória, por e-mail e por IP. É suficiente para uma única instância
da API (o caso do plano gratuito do Render); com várias instâncias, o contador precisaria ficar
num armazenamento compartilhado (ex.: Redis ou o próprio banco).
"""

import time
from collections import defaultdict, deque
from threading import Lock


class LoginLimiter:
    def __init__(self, max_per_email: int = 5, max_per_ip: int = 20, window_seconds: int = 15 * 60):
        self.max_per_email = max_per_email
        self.max_per_ip = max_per_ip
        self.window = window_seconds
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def _recent(self, key: str, now: float) -> deque[float]:
        q = self._failures[key]
        while q and now - q[0] >= self.window:
            q.popleft()
        if not q:
            del self._failures[key]  # não acumula chaves antigas na memória
            return deque()
        return q

    def retry_after(self, email: str, ip: str) -> int:
        """Segundos até poder tentar de novo; 0 se a tentativa é permitida."""
        now = time.monotonic()
        wait = 0.0
        with self._lock:
            for key, limit in ((f"email:{email}", self.max_per_email), (f"ip:{ip}", self.max_per_ip)):
                q = self._recent(key, now)
                if len(q) >= limit:
                    wait = max(wait, self.window - (now - q[0]))
        return int(wait) + 1 if wait else 0

    def record_failure(self, email: str, ip: str) -> None:
        now = time.monotonic()
        with self._lock:
            self._failures[f"email:{email}"].append(now)
            self._failures[f"ip:{ip}"].append(now)

    def reset(self, email: str) -> None:
        with self._lock:
            self._failures.pop(f"email:{email}", None)

    def clear(self) -> None:
        with self._lock:
            self._failures.clear()


login_limiter = LoginLimiter()
