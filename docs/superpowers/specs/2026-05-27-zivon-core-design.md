# Zivon Core — Design Spec

**Date:** 2026-05-27
**Contest:** Project Zivon / JARVIS Challenge — INR 20,000 Myntra prize
**Deliverable:** Voice-only AI presence as a Next.js website, deployed to Vercel.

## Goal

Win the contest. Scorecard:

| Weight | Criterion | Plan |
|---|---|---|
| 30% | State Design (4 states, recognizable across room) | Single dominant Core, hard-distinct color + motion per state |
| 20% | Transitions | Framer Motion with shared `layoutId`, color crossfade, no snap-cuts |
| 20% | Craft & Motion | Real-time mic/TTS-driven amplitude, ambient hum, boot sequence |
| 20% | Originality | WebGL shader distortion on core, audio-reactive everything |
| 10% | It Actually Works | Browser-native Gemini Live, mic in → audible reply out |

## Concept

**"The Core."** A single luminous circular presence centered on screen. No chat bubbles, no typing, no buttons. The interface IS Zivon. Four states are four distinct visual languages of the same core entity.

## Stack

- Next.js 16 (App Router, TypeScript)
- Tailwind v4
- Framer Motion (state transitions)
- `@google/genai` browser SDK — direct browser → Gemini Live
- Web Audio API — mic capture, RMS levels, TTS analysis
- Deploy: Vercel
- API key: `NEXT_PUBLIC_GEMINI_API_KEY` (ephemeral, restricted to contest domain)

## Four States

| State | Color | Visual | Motion | Drive |
|---|---|---|---|---|
| Neutral | white→cyan `#9cf3ff` | Soft breathing orb + slow dashed rotating ring | 3.6s breath, 24s ring | idle |
| Listening | cyan `#46e7ff` | Core + concentric rings collapsing INWARD + live mic EQ bars | 2.4s rings, realtime EQ | mic RMS |
| Thinking | violet `#b59cff` | Core (smaller, denser) + 4 orbital particles, varied speeds | 1.1s pulse, 3-6s orbits | timer + tool events |
| Speaking | gold `#ffb547` | Core + rings expanding OUTWARD + EQ dancing with TTS | 1.8s rings, realtime EQ | TTS PCM RMS |

Color tokens, ring geometry, and EQ bar code ported from `temp.html` (contest page) — then pushed further with realtime audio.

## Transitions

Each transition ≥ 400ms, ≤ 700ms. Snap-cuts disqualifying per brief.

- **Neutral → Listening:** color crossfade cyan → bright cyan; rotating ring decays; first inward ring spawns.
- **Listening → Thinking:** last inward ring inverts direction at minimum radius, expands as orbital seed; color shifts cyan → violet via interpolated HSL.
- **Thinking → Speaking:** orbital particles spiral inward into core; first outward ring blooms; violet → gold.
- **Speaking → Neutral:** outward rings fade; core slows breath; gold → cyan.

Implementation: single SVG element with `<motion.circle>` for core (shared `layoutId="core"`), AnimatePresence for state-specific overlays. CSS custom property `--state-hue` interpolates via Framer Motion's `useTransform`.

## Originality moves (the 20%)

1. **Mic-driven core distortion** — Web Audio analyser feeds amplitude to a 2D Canvas or WebGL fragment shader that warps the core's silhouette in real-time during Listening.
2. **TTS waveform → outward rings** — analyze the Gemini Live audio output PCM with another AnalyserNode; ring birth rate and EQ bars driven by speech energy.
3. **Boot sequence** — first load: scene fades from black, rings assemble from off-canvas (1.2s), then settle into Neutral. Once per session.
4. **Ambient core hum** — low gold drone (90Hz sine + filtered noise) gated to Speaking state, faded in 200ms, out 600ms.
5. **CRT scanline overlay** — subtle (`opacity: 0.04`), with chromatic aberration on state changes.
6. **Acknowledgement gesture** — on Neutral → Listening, core briefly nods (scaleY pulse) like a person registering attention.

## Architecture

```
zivon-core/
├── app/
│   ├── layout.tsx          # fonts, scene background, global tokens
│   ├── page.tsx            # full-screen Core, single page
│   └── globals.css         # CSS vars (cyan/violet/gold), scanline
├── components/
│   ├── core/
│   │   ├── Core.tsx        # state machine + SVG composition
│   │   ├── StateNeutral.tsx
│   │   ├── StateListening.tsx
│   │   ├── StateThinking.tsx
│   │   ├── StateSpeaking.tsx
│   │   ├── EQBars.tsx      # shared, amplitude-driven
│   │   └── Rings.tsx       # shared, direction prop
│   ├── scene/
│   │   ├── SceneBg.tsx     # grid + vignette from temp.html
│   │   └── Scanline.tsx
│   └── ui/
│       └── StatusLine.tsx  # tiny status text bottom-center
├── hooks/
│   ├── useMicLevel.ts      # Web Audio AnalyserNode → RMS
│   ├── useTtsLevel.ts      # tap Gemini audio output
│   └── useGeminiLive.ts    # @google/genai session, state events
├── lib/
│   ├── stateMachine.ts     # State enum, valid transitions
│   └── audio.ts            # AudioContext singleton, helpers
└── public/
    └── (no assets — all SVG/CSS)
```

## State Machine

```ts
type State = 'neutral' | 'listening' | 'thinking' | 'speaking';
```

Events:
- `gemini.connected` → neutral
- `gemini.userSpeechStart` → listening
- `gemini.userSpeechEnd` → thinking
- `gemini.responseStart` → speaking
- `gemini.responseEnd` → neutral
- `gemini.error` → neutral (status line shows error)

`useGeminiLive` exposes `{ state, micLevel, ttsLevel, error }`.

## Gemini Live integration

Model: `gemini-2.0-flash-exp` (or latest realtime model at build time).
Modality: AUDIO ↔ AUDIO. System prompt: short Jarvis persona.
Mic: `MediaDevices.getUserMedia({ audio: true })`, PCM via AudioWorklet, 16kHz mono.
Output: stream PCM frames into AudioBufferSourceNode chain.

API key strategy: ephemeral key created via Google AI Studio for the contest, scoped to the deployed origin. Rotate post-judging. Use `NEXT_PUBLIC_GEMINI_API_KEY` (acceptable risk for contest demo).

## Layout

- Full viewport, dark `#03060c` base.
- Scene background (subtle grid + radial vignette, ported from `temp.html`).
- Core: centered, ~min(50vw, 50vh).
- Status line: bottom-center, tiny mono text (e.g. "LISTENING", "THINKING"), fades opacity 0.3 → 0.6 on state change.
- Top-right: tiny "Z" mark + project codename.
- No nav, no scroll. Press `Space` to mute/unmute; `Esc` clears session.

## Submission deliverables

1. Live Vercel URL.
2. 45s screencap MP4 cycling the 4 states.
3. GitHub repo link.
4. One-paragraph rationale in the entry form.

## Non-goals

- No chat transcript UI.
- No settings page.
- No mobile-specific layout (judge will view on desktop). Basic responsive only.
- No auth, no multi-user.
- No backend.

## Risks & mitigations

- **API key leak:** ephemeral key, rotate after judging. Domain-restricted in Google AI Studio.
- **Browser mic permission denial:** show prompt explainer, fall back to a manual demo mode that cycles states on click.
- **Gemini Live cost during judging:** set quota cap; if exceeded, fall back to demo mode.
- **Safari audio autoplay restrictions:** require explicit click to start (acceptable, gives "tap the core to begin" moment).
