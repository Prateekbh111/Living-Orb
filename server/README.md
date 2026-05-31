# Voice Backend (LiveKit Agent)

LiveKit Agents worker. Browser ↔ LiveKit Cloud ↔ this agent ↔ OpenAI Realtime.

## Setup

```bash
cd server
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Create `server/.env`:

```
LIVEKIT_URL=wss://<project>.livekit.cloud
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
OPENAI_API_KEY=...
OPENAI_REALTIME_MODEL=gpt-4o-realtime-preview
OPENAI_VOICE=alloy
```

Get LiveKit creds at https://cloud.livekit.io → Project → Settings → Keys.

## Run

Dev (hot reload):
```bash
python agent.py dev
```

Production:
```bash
python agent.py start
```

Agent connects to LiveKit Cloud, picks up jobs when frontend joins a room.

## Frontend env

`.env.local` (Next.js):
```
LIVEKIT_URL=wss://<project>.livekit.cloud
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
```

Token issued at `/api/connection-details`.
