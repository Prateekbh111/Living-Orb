"""Telemetry delta detection + narration rate-limiter.

Frame keys match `lib/jarvis/types.ts::TelemetryFrame` so the agent and HUD
agree on slot names.
"""
from __future__ import annotations
import time
from dataclasses import dataclass, field
from typing import Optional

METRIC_LABELS: dict[str, str] = {
    "mau": "Monthly active users",
    "dau_mau": "DAU over MAU",
    "wau_mau": "WAU over MAU",
    "w1_retention": "Week-one retention",
    "paid_users": "Paid users",
    "time_spent_per_dau": "Time per DAU",
}

# Per-metric trigger threshold (%). Lower for high-signal KPIs.
THRESHOLDS: dict[str, float] = {
    "mau": 1.0,
    "dau_mau": 1.5,
    "wau_mau": 1.5,
    "w1_retention": 3.0,
    "paid_users": 1.0,
    "time_spent_per_dau": 2.0,
}

NARRATION_COOLDOWN_S = 15.0


@dataclass
class TelemetryWatcher:
    last_frame: Optional[dict] = None
    last_narration_ts: float = 0.0
    history: list[dict] = field(default_factory=list)
    history_len: int = 20

    def ingest(self, frame: dict) -> Optional[dict]:
        """Add a frame. Return a narration descriptor if one should fire, else None."""
        self.history.append(frame)
        if len(self.history) > self.history_len:
            self.history = self.history[-self.history_len :]

        if self.last_frame is None or len(self.history) < 2:
            self.last_frame = frame
            return None

        now = time.time()
        if now - self.last_narration_ts < NARRATION_COOLDOWN_S:
            self.last_frame = frame
            return None

        # Delta vs the oldest frame within our short window (or the prior frame
        # if window is shallow). Cached Mongo data only changes every ~hour, so
        # rotating through KPIs on a fixed cadence is more useful than waiting
        # for actual deltas.
        base = self.history[0]
        strongest = None
        for k, label in METRIC_LABELS.items():
            cur = frame.get(k)
            prev = base.get(k)
            if cur is None or prev is None or prev == 0:
                continue
            delta_pct = ((cur - prev) / prev) * 100.0
            if abs(delta_pct) < THRESHOLDS.get(k, 2.0):
                continue
            if strongest is None or abs(delta_pct) > abs(strongest["delta_pct"]):
                strongest = {
                    "key": k,
                    "label": label,
                    "delta_pct": delta_pct,
                    "direction": "up" if delta_pct >= 0 else "down",
                    "current": cur,
                }

        self.last_frame = frame
        if strongest is None:
            # Fallback: nothing crossed threshold (likely because Mongo cache
            # hasn't refreshed). Cycle through KPIs so the HUD still gets a
            # reveal every cooldown window.
            cycle_idx = int(now // NARRATION_COOLDOWN_S) % len(METRIC_LABELS)
            cycle_key = list(METRIC_LABELS.keys())[cycle_idx]
            cur = frame.get(cycle_key)
            if cur is None:
                return None
            strongest = {
                "key": cycle_key,
                "label": METRIC_LABELS[cycle_key],
                "delta_pct": 0.0,
                "direction": "steady",
                "current": cur,
            }

        self.last_narration_ts = now
        return strongest


def format_value(key: str, v: float) -> str:
    if key == "mau" or key == "paid_users":
        return f"{int(round(v)):,}"
    if key in ("dau_mau", "wau_mau", "w1_retention"):
        return f"{v:.1f}%"
    if key == "time_spent_per_dau":
        return f"{v:.1f} minutes per session"
    return f"{v:.2f}"
