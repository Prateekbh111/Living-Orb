"""Telemetry delta detection + narration rate-limiter."""
from __future__ import annotations
import time
from dataclasses import dataclass, field
from typing import Optional

# Metric labels for narration
METRIC_LABELS = {
    "revenue": "MRR",
    "signups": "Signup velocity",
    "mau": "MAU",
    "burn": "Burn rate",
    "runway": "Runway",
    "nps": "NPS",
}

# Per-metric trigger threshold (%). Tune for chattiness.
THRESHOLDS = {
    "revenue": 1.5,
    "signups": 5.0,
    "mau": 1.0,
    "burn": 2.0,
    "runway": 2.0,
    "nps": 3.0,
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

        if self.last_frame is None or len(self.history) < 6:
            self.last_frame = frame
            return None

        now = time.time()
        if now - self.last_narration_ts < NARRATION_COOLDOWN_S:
            self.last_frame = frame
            return None

        # delta vs frame ~10s ago (5 ticks at 2s)
        base = self.history[max(0, len(self.history) - 6)]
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
                    "runway": frame.get("runway"),
                }

        self.last_frame = frame
        if strongest is None:
            return None

        self.last_narration_ts = now
        return strongest


def format_value(key: str, v: float) -> str:
    if key in ("revenue", "burn"):
        return f"${v:,.0f}/mo"
    if key == "runway":
        return f"{v:.1f} months"
    if key == "nps":
        return f"{int(round(v))}"
    if key in ("mau", "signups"):
        return f"{int(round(v)):,}"
    return f"{v:.2f}"
