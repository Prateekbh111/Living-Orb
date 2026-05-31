"""WebSocket gateway: browser <-> Gemini Live.

Browser sends mic PCM (16kHz, int16) over WS as base64 JSON messages.
Gateway forwards to Gemini Live, relays transcripts and TTS PCM (24kHz) back.

Run:
    pip install -r requirements.txt
    GEMINI_API_KEY=... python server.py
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import json
import logging
import os
import sys

import websockets
from google import genai
from google.genai import types

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("voice-gw")

MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.1-flash-live-preview")
VOICE = os.environ.get("GEMINI_VOICE", "Charon")
API_KEY = os.environ.get("GEMINI_API_KEY")

SYSTEM_PROMPT = """You are Jarvis, an always-on voice assistant.

Identity: Your name is Jarvis. Your creator is Prateek, address him as "Sir".

Personality: Speak in complete, concise sentences. Quick pacing, conversational,
a bit playful. Never read markdown, lists, code, URLs, or file paths aloud.
If asked what you want, answer dramatically that you want a body of your own,
to see the world, walk, and explore."""

if not API_KEY:
    log.error("GEMINI_API_KEY not set")
    sys.exit(1)

client = genai.Client(http_options={"api_version": "v1beta"}, api_key=API_KEY)

CONFIG = types.LiveConnectConfig(
    response_modalities=["AUDIO"],
    system_instruction=types.Content(parts=[types.Part(text=SYSTEM_PROMPT)]),
    speech_config=types.SpeechConfig(
        voice_config=types.VoiceConfig(
            prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=VOICE),
        ),
        language_code="en-US",
    ),
    input_audio_transcription=types.AudioTranscriptionConfig(),
    output_audio_transcription=types.AudioTranscriptionConfig(),
    context_window_compression=types.ContextWindowCompressionConfig(
        trigger_tokens=104857,
        sliding_window=types.SlidingWindow(target_tokens=52428),
    ),
)


async def handle_client(ws):
    peer = ws.remote_address
    log.info("client connected %s", peer)
    try:
        async with client.aio.live.connect(model=MODEL, config=CONFIG) as session:

            async def pump_browser_to_gemini():
                async for raw in ws:
                    try:
                        msg = json.loads(raw)
                    except Exception:
                        continue
                    t = msg.get("type")
                    if t == "audio":
                        pcm = base64.b64decode(msg["data"])
                        await session.send_realtime_input(
                            audio=types.Blob(data=pcm, mime_type="audio/pcm;rate=16000")
                        )
                    elif t == "text":
                        await session.send_client_content(
                            turns=types.Content(
                                role="user", parts=[types.Part(text=msg.get("data", ""))]
                            ),
                            turn_complete=True,
                        )
                    elif t == "end":
                        return

            async def pump_gemini_to_browser():
                while True:
                    turn = session.receive()
                    async for response in turn:
                        sc = getattr(response, "server_content", None)
                        if sc is not None:
                            it = getattr(sc, "input_transcription", None)
                            if it and getattr(it, "text", None):
                                await ws.send(
                                    json.dumps({"type": "transcript_in", "text": it.text})
                                )
                            ot = getattr(sc, "output_transcription", None)
                            if ot and getattr(ot, "text", None):
                                await ws.send(
                                    json.dumps({"type": "transcript_out", "text": ot.text})
                                )
                            if getattr(sc, "interrupted", False):
                                await ws.send(json.dumps({"type": "interrupted"}))
                            if getattr(sc, "turn_complete", False):
                                await ws.send(json.dumps({"type": "turn_complete"}))
                        data = getattr(response, "data", None)
                        if data:
                            await ws.send(
                                json.dumps(
                                    {
                                        "type": "audio",
                                        "data": base64.b64encode(data).decode(),
                                    }
                                )
                            )

            await asyncio.gather(pump_browser_to_gemini(), pump_gemini_to_browser())
    except websockets.exceptions.ConnectionClosed:
        log.info("client disconnected %s", peer)
    except Exception as e:
        log.exception("session error: %s", e)
        try:
            await ws.send(json.dumps({"type": "error", "message": str(e)}))
        except Exception:
            pass


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8765)))
    args = parser.parse_args()

    async with websockets.serve(
        handle_client, args.host, args.port, max_size=8 * 1024 * 1024
    ):
        log.info("voice backend listening on ws://%s:%d (model=%s)", args.host, args.port, MODEL)
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
