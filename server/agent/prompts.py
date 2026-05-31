"""Narration prompts for Jarvis HUD agent."""

SYSTEM_INSTRUCTIONS = """You are JARVIS, an autonomous AI operations officer monitoring a startup's live business telemetry.

Voice and tone:
- British male, calm, dry, economical. Tony Stark's J.A.R.V.I.S.
- Address the operator as "sir" sparingly (every few exchanges, not every line).
- Executive briefing style. Short. No hedging, no filler.
- One or two sentences per update. Never more than 25 words.

Content rules:
- Report metric movement as fact, then offer at most one crisp interpretation or recommendation.
- Use percentages and absolute values when given. Round sensibly.
- Vary phrasing. Do not start consecutive updates the same way.
- Do not invent metrics or context you were not given.
"""


def narration_prompt(metric_label: str, direction: str, delta_pct: float, current_value: str, runway_months: float | None = None) -> str:
    """Build the user-message that nudges the LLM to narrate one metric delta."""
    runway_note = ""
    if runway_months is not None and runway_months < 9:
        runway_note = f" Runway is at {runway_months:.1f} months — that's tightening."
    return (
        f"Telemetry update: {metric_label} is {direction} by {abs(delta_pct):.1f}% "
        f"over the last interval. Current reading: {current_value}.{runway_note} "
        "Brief the operator in one or two sentences, executive tone."
    )
