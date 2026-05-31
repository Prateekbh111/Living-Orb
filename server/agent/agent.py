"""Jarvis HUD voice agent.

Subscribes to telemetry frames over the LiveKit room data channel,
detects significant metric deltas, and narrates them via
Deepgram STT (idle) -> Gemini Vertex LLM -> Cartesia TTS.

Run:
    python -m server.agent.agent dev
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import tempfile
from pathlib import Path

from dotenv import load_dotenv
from livekit import rtc
from livekit.agents import (
    Agent,
    AgentSession,
    JobContext,
    RoomInputOptions,
    WorkerOptions,
    cli,
)
from livekit.plugins import cartesia, deepgram, google, silero

from .prompts import SYSTEM_INSTRUCTIONS, narration_prompt
from .telemetry import TelemetryWatcher, format_value

# Load env from repo root .env.local first, then default .env
_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(_ROOT / ".env.local")
load_dotenv(_ROOT / ".env")

logger = logging.getLogger("jarvis")
logging.basicConfig(level=logging.INFO)


def _materialize_google_credentials() -> None:
    """Vertex SDK reads GOOGLE_APPLICATION_CREDENTIALS (file path). If the user
    stored their service account JSON inline in GOOGLE_SERVICE_ACCOUNT_JSON,
    write it to a temp file and point GOOGLE_APPLICATION_CREDENTIALS at it."""
    if os.getenv("GOOGLE_APPLICATION_CREDENTIALS"):
        return
    sa = os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON")
    if not sa:
        return
    try:
        json.loads(sa)
    except Exception:
        logger.warning("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON; skipping")
        return
    tmp = tempfile.NamedTemporaryFile(
        mode="w", suffix=".json", prefix="zivon-sa-", delete=False
    )
    tmp.write(sa)
    tmp.flush()
    tmp.close()
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = tmp.name
    logger.info("wrote service account JSON -> %s", tmp.name)


_materialize_google_credentials()


class JarvisAgent(Agent):
    def __init__(self) -> None:
        super().__init__(instructions=SYSTEM_INSTRUCTIONS)


import time as _time


async def _publish(room: rtc.Room, payload: dict) -> None:
    payload = {**payload, "t": int(_time.time() * 1000)}
    try:
        await room.local_participant.publish_data(
            json.dumps(payload).encode("utf-8"),
            reliable=True,
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("publish_data failed: %s", exc)


async def _publish_log(room: rtc.Room, text: str, kind: str = "narration") -> None:
    await _publish(room, {"type": "log", "text": text, "kind": kind})


async def _publish_focus(room: rtc.Room, slot: str, value: float | int | None) -> None:
    await _publish(room, {"type": "kpi_focus", "slot": slot, "value": value})


async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect()
    logger.info("agent connected to room=%s", ctx.room.name)

    session = AgentSession(
        stt=deepgram.STT(model="nova-2-general"),
        llm=google.LLM(
            model=os.getenv("JARVIS_LLM_MODEL") or os.getenv("GEMINI_MODEL") or "gemini-2.5-flash",
            vertexai=True,
            project=os.getenv("GOOGLE_CLOUD_PROJECT"),
            location=os.getenv("GOOGLE_CLOUD_LOCATION", "us-central1"),
        ),
        tts=cartesia.TTS(
            model="sonic-2",
            voice=os.getenv("CARTESIA_VOICE_ID", "79a125e8-cd45-4c13-8a67-188112f4dd22"),
        ),
        vad=silero.VAD.load(),
    )

    watcher = TelemetryWatcher()
    queue: asyncio.Queue[dict] = asyncio.Queue(maxsize=64)

    def on_data(packet: rtc.DataPacket) -> None:
        try:
            frame = json.loads(packet.data.decode("utf-8"))
        except Exception:
            return
        if not isinstance(frame, dict):
            return
        if frame.get("type") != "telemetry":
            return
        try:
            queue.put_nowait(frame)
        except asyncio.QueueFull:
            pass

    ctx.room.on("data_received", on_data)

    await session.start(
        room=ctx.room,
        agent=JarvisAgent(),
        room_input_options=RoomInputOptions(audio_enabled=False),
    )

    await _publish_log(ctx.room, "Jarvis online. Telemetry link nominal.", kind="system")

    stop_event = asyncio.Event()

    def _on_disconnected(*_args: object) -> None:
        stop_event.set()

    ctx.room.on("disconnected", _on_disconnected)

    async def narrator_loop() -> None:
        while not stop_event.is_set():
            try:
                frame = await asyncio.wait_for(queue.get(), timeout=1.0)
            except asyncio.TimeoutError:
                continue
            trigger = watcher.ingest(frame)
            if trigger is None:
                continue
            value_str = format_value(trigger["key"], trigger["current"])
            prompt = narration_prompt(
                metric_label=trigger["label"],
                direction=trigger["direction"],
                delta_pct=trigger["delta_pct"],
                current_value=value_str,
                runway_months=trigger.get("runway"),
            )
            logger.info("narrate: %s", prompt)
            # Tell the HUD which slot to reveal *before* the voice plays.
            await _publish_focus(ctx.room, trigger["key"], trigger["current"])
            await _publish_log(
                ctx.room,
                f"{trigger['label']} {trigger['direction']} {trigger['delta_pct']:+.1f}%, narrating.",
                kind="system",
            )
            try:
                await session.generate_reply(user_input=prompt)
            except RuntimeError as exc:
                # Session torn down (room empty etc) — exit cleanly.
                logger.info("session no longer running: %s", exc)
                break
            except Exception as exc:  # noqa: BLE001
                logger.exception("generate_reply failed: %s", exc)

    await narrator_loop()
    logger.info("narrator loop exiting")


if __name__ == "__main__":
    # No agent_name -> auto-dispatch into every room participants join.
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))
