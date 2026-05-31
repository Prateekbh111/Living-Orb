# Jarvis HUD — Design Doc

## Goal
Full-screen Iron-Man style command center at `/jarvis`. Center holographic orb, surround panels show live mock startup metrics. Autonomous voice agent ("Jarvis") narrates metric changes in ambient loop. Demo-ready, no real backend integrations.

## Scope (locked decisions)

| Area | Decision |
|---|---|
| Slice | HUD shell + live **mock** telemetry (no real connectors) |
| Layout | Cockpit — center orb, symmetric panels, narration ticker |
| Route | New `/jarvis` (existing `/` untouched) |
| Theme | HUD cyan/teal, Iron Man vibe |
| Metrics | revenue, signups, MAU, burn, runway, NPS, agent log |
| Voice stack | LiveKit Agents on LiveKit Cloud |
| Pipeline | Deepgram STT → Gemini (Vertex) LLM → Cartesia TTS |
| Agent behavior | Narrate only. Ambient triggers on metric delta. No tool calls, no user voice input (yet). |
| Architecture | HUD owns telemetry. Publishes to LiveKit room data channel. Agent subscribes + narrates. |

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│ Next.js /jarvis (browser)                                   │
│  - mock telemetry ticker (client or SSE from route)         │
│  - HUD render: orb + panels + ticker                        │
│  - livekit-client: subscribes to agent audio + data echoes  │
└──────────────────────┬──────────────────────────────────────┘
                       │ (1) publishMetrics(state) via room data channel
                       ▼
            ┌────────────────────┐
            │ LiveKit Cloud Room │
            └────────┬───────────┘
                     │ (2) data channel fan-out
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ Python LiveKit Agent worker                                 │
│  - on data: diff against last state → if delta >threshold:  │
│      → inject system note into LLM session                  │
│      → Gemini (Vertex) generates narration                  │
│      → Cartesia TTS → publish audio track to room           │
│  - Deepgram STT idle (no user input this scope)             │
└─────────────────────────────────────────────────────────────┘
```

### Telemetry source
- Mock ticker in browser (`hooks/useMockTelemetry.ts`). Every 2–5s mutate state with bounded random walk per metric.
- Publish JSON payload `{ revenue, signups, mau, burn, runway, nps, t }` to room data channel via livekit-client.
- HUD reads same state directly (no round-trip).

### Delta trigger
- Agent stores last seen metrics. On new payload:
  - If any metric changed > X% (default 3%) OR runway crosses month boundary → trigger narration.
  - Rate-limit: max 1 narration per 15s to avoid chatter.
- Narration prompt template: "Status update: {metric} {direction} by {delta}. Current {value}. Comment in 1–2 sentences, executive briefing tone."

### Agent log panel
- Agent emits structured events to data channel alongside speech: `{type:"log", text:"MAU up 8%, narrating"}`.
- HUD ticker renders rolling list.

## File layout (new)

```
app/jarvis/
  page.tsx                 # entry, room connect, full-screen HUD
  layout.tsx               # disable global chrome
components/jarvis/
  Cockpit.tsx              # grid shell
  Orb.tsx                  # R3F holographic orb (port existing CoreScene, recolor cyan)
  MetricCard.tsx           # one metric (label, value, sparkline, delta arrow)
  AgentLogTicker.tsx       # rolling narration + log feed
  StatusRail.tsx           # connection/agent state indicators
hooks/
  useLiveKitRoom.ts        # connect, token fetch, audio attach
  useMockTelemetry.ts      # ticker + publish to data channel
  useAgentEvents.ts        # subscribe data channel, parse logs
app/api/livekit-token/
  route.ts                 # mints participant JWT (server-side, env-gated)
server/agent/
  agent.py                 # LiveKit agent entrypoint (replaces server/server.py for /jarvis)
  telemetry.py             # delta detector + narration scheduler
  prompts.py               # narration system prompt + templates
  requirements.txt
```

## Dependencies

**Frontend (`package.json`):**
- `livekit-client` (browser SDK)
- `@livekit/components-react` (optional — useful primitives)
- keep existing `three`, `@react-three/fiber`, `@react-three/drei`

**Backend (`server/agent/requirements.txt`):**
- `livekit-agents`
- `livekit-plugins-deepgram`
- `livekit-plugins-google` (Vertex)
- `livekit-plugins-cartesia`
- `livekit-plugins-silero` (VAD, even if no user input — required by pipeline)

## Env vars

```
# LiveKit Cloud
LIVEKIT_URL=wss://<project>.livekit.cloud
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...

# Vertex AI (Gemini)
GOOGLE_APPLICATION_CREDENTIALS=/path/to/sa.json
GOOGLE_CLOUD_PROJECT=...
GOOGLE_CLOUD_LOCATION=us-central1

# Deepgram
DEEPGRAM_API_KEY=...

# Cartesia
CARTESIA_API_KEY=...
```

## Visual spec

- Background: radial gradient `#08243a` → `#020a14`.
- Primary text/strokes: `#7fd9ff`. Accent: `#00ffd0`. Warning: `#ff7b54`.
- Font: `SF Mono` / `JetBrains Mono` for data; uppercase tracking-wide labels.
- Orb: existing plasma bubble, recolored to cyan plasma + cyan rim fresnel. Pulse on narration.
- Panels: thin 1px cyan borders, corner brackets, scanline overlay (subtle).
- Sparklines: 60s rolling window per metric.

## Phasing

1. **Skeleton**: `/jarvis` route + Cockpit layout + static mock data + recolored orb. No LiveKit. (~1 sitting)
2. **Mock telemetry**: ticker hook + sparklines + delta animations. Still no LiveKit. (~1 sitting)
3. **LiveKit room + token route**: HUD connects, agent worker stub joins, logs roundtrip. (~1 sitting)
4. **Narration pipeline**: Deepgram/Vertex/Cartesia plugins wired, delta detector, ambient narration. (~1–2 sittings)
5. **Polish**: orb pulse on speech, agent log ticker, status rail, scanlines. (~1 sitting)

## Non-goals (this scope)
- Real Stripe/AppStore/Meta connectors.
- User voice input / wake word.
- Tool calls / autonomous actions.
- Persistence (telemetry resets on reload — fine).
- Auth (single-user demo).

## Open questions
- Token route auth? (recommend simple shared-secret header for now; replace before any public deploy)
- Where to deploy agent worker? (LiveKit Cloud agents dispatch vs self-hosted container) — defer until phase 3.
