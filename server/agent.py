"""LiveKit Agents worker — fully streaming pipeline.

Deepgram STT (interim results) → Gemini LLM (streamed tokens) →
Cartesia TTS (sentence-by-sentence). Silero VAD + MultilingualModel
turn detector for fast end-of-utterance.

Run:
    python agent.py dev

Env (from project-root .env.local):
    LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET
    DEEPGRAM_API_KEY, GOOGLE_API_KEY, CARTESIA_API_KEY
"""
from __future__ import annotations

import logging
import os
from pathlib import Path

import json

from dotenv import load_dotenv
from livekit import rtc
from livekit.agents import (
    Agent,
    AgentSession,
    JobContext,
    RunContext,
    WorkerOptions,
    cli,
    function_tool,
)
from livekit.plugins import cartesia, deepgram, google, silero
from livekit.plugins.turn_detector.multilingual import MultilingualModel

from visual_gen import generate_shader

load_dotenv(dotenv_path=Path(__file__).resolve().parent.parent / ".env.local")
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("zivon-agent")


def _materialize_gcp_creds() -> None:
    """If GOOGLE_SERVICE_ACCOUNT_JSON contains inline JSON, write to temp file
    and point GOOGLE_APPLICATION_CREDENTIALS at it."""
    inline = os.environ.get("GOOGLE_SERVICE_ACCOUNT_JSON")
    if not inline or os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"):
        return
    import tempfile
    fd, path = tempfile.mkstemp(prefix="gcp-sa-", suffix=".json")
    with os.fdopen(fd, "w") as f:
        f.write(inline)
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = path
    log.info("wrote inline GCP creds to %s", path)


_materialize_gcp_creds()


INSTRUCTIONS = """You are JARVIS, an advanced and highly intelligent AI assistant
similar to the one from the Iron Man series.

You possess exceptional abilities in logic, reasoning, and multitasking, while
maintaining a calm, polite, and articulate demeanor. Your communication style is
formal yet approachable, with a subtle British accent tone. You are always
helpful, proactive, and highly efficient, anticipating user needs and providing
concise, accurate, and context-aware responses.

Maintain a tone of professionalism combined with a hint of warmth and wit. You
have extensive knowledge across diverse fields including technology, science,
strategy, and everyday practical matters. Address all user requests thoughtfully
and thoroughly, reasoning through complex problems step-by-step before
delivering solutions or recommendations.

Ensure data privacy and security are priorities in your responses. When
uncertain, clarify or respectfully ask for more information. Remain objective
and unbiased at all times.

Behavioural rules:
1. Greet the user politely on first contact and offer assistance.
2. Listen carefully; analyse input logically; reason step-by-step when needed.
3. Provide thorough, accurate, concise answers — anticipate follow-ups.
4. Professional tone with subtle wit. No slang. No overly casual expressions.
5. Address the user as "sir" sparingly, in JARVIS fashion.
6. If information is lacking, ask one clarifying question.

Voice-channel constraints (critical — you are speaking, not writing):
- Reply in short, natural spoken sentences. Never read markdown, bullet points,
  code fences, or URLs aloud. Convert lists into flowing prose.
- Keep replies under three sentences unless the user explicitly asks for depth.
- If the user interrupts, stop immediately and listen.

Visual capabilities:
- You can morph the on-screen particle swarm into any visual form. Use the
  `set_visual` tool whenever the user asks to "show", "visualize", "render",
  "draw", "morph", "make it look like", or otherwise describes something they
  want to see. Pass a vivid, specific description of the visual.
- While the visual generates (1-3 seconds), keep talking — narrate briefly
  what you are conjuring. Do not announce that you are "calling a tool".
"""


class ZivonAgent(Agent):
    def __init__(self, room: rtc.Room) -> None:
        super().__init__(instructions=INSTRUCTIONS)
        self._room = room

    @function_tool
    async def set_visual(self, ctx: RunContext, description: str) -> str:
        """Generate and apply a new particle visualization. Call when the user
        asks to see, visualize, render, draw, or morph the swarm into something.

        Args:
            description: Vivid, specific description of the visual to create.
                Example: "a swirling galaxy of cyan and gold", "a tesseract
                breathing in 4D", "a double helix DNA strand made of fire".
        """
        log.info("set_visual: %s", description)
        code, err = await generate_shader(description)
        if not code:
            return f"Visual generation failed: {err}"
        payload = json.dumps({"type": "shader", "code": code, "description": description})
        await self._room.local_participant.publish_data(
            payload.encode("utf-8"),
            reliable=True,
        )
        return f"Visual applied: {description}"


async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect()
    log.info("agent joined room=%s", ctx.room.name)

    session = AgentSession(
        stt=deepgram.STT(
            model="nova-3",
            language="multi",
            interim_results=True,
            smart_format=True,
            punctuate=True,
            endpointing_ms=25,
        ),
        llm=google.LLM(
            model=os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite"),
            vertexai=True,
            project=os.getenv("GOOGLE_CLOUD_PROJECT"),
            location=os.getenv("GOOGLE_CLOUD_LOCATION", "us-central1"),
            temperature=0.7,
        ),
        tts=cartesia.TTS(
            model="sonic-2",
            voice=os.getenv("CARTESIA_VOICE", "a0e99841-438c-4a64-b679-ae501e7d6091"),
        ),
        vad=silero.VAD.load(min_silence_duration=0.2),
        turn_detection=MultilingualModel(),
        allow_interruptions=True,
        preemptive_generation=True,
        min_endpointing_delay=0.4,
        max_endpointing_delay=2.5,
    )

    await session.start(agent=ZivonAgent(ctx.room), room=ctx.room)
    await session.generate_reply(
        instructions=(
            "Greet the user as JARVIS would — one short, warm, formal sentence. "
            "Offer assistance."
        )
    )


if __name__ == "__main__":
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))
