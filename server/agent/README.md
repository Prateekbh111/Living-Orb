# Jarvis HUD Agent

LiveKit voice agent that narrates business telemetry deltas in real time.

## Setup

```bash
cd server/agent
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Env (put in repo root `.env.local` or export)

```
LIVEKIT_URL=wss://<project>.livekit.cloud
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...

# Vertex (Gemini)
GOOGLE_APPLICATION_CREDENTIALS=/abs/path/to/sa.json
GOOGLE_CLOUD_PROJECT=...
GOOGLE_CLOUD_LOCATION=us-central1

# STT / TTS
DEEPGRAM_API_KEY=...
CARTESIA_API_KEY=...
CARTESIA_VOICE_ID=79a125e8-cd45-4c13-8a67-188112f4dd22   # default British male

# Optional
JARVIS_LLM_MODEL=gemini-2.5-flash
```

## Run

```bash
# from repo root, with env loaded
python -m server.agent.agent dev
```

The agent connects to the same LiveKit project as the HUD. Open
`http://localhost:3000/jarvis` — HUD joins the `jarvis-hud` room and starts
publishing telemetry frames. Agent narrates significant deltas.

## How it works

- HUD publishes telemetry JSON to the room data channel every 2s.
- `TelemetryWatcher` keeps a rolling window, computes 10s deltas per metric,
  picks the strongest delta exceeding its threshold, and rate-limits to one
  narration per 15s.
- On trigger: builds a templated prompt, calls `session.generate_reply`,
  LLM phrases it, Cartesia TTS speaks it into the room audio track.
- A structured `log` event is also published to the data channel so the HUD
  feed shows "X up Y%, narrating" before the voice plays.
