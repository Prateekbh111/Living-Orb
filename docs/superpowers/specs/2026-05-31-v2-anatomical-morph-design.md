# /v2 — Anatomical Morph Voice Orb

**Status:** Design approved 2026-05-31
**Surface:** `http://localhost:3000/v2`
**Goal:** Score highly on the rubric (State Design 30%, Transitions 20%, Craft 20%, Originality 20%, Works 10%) by giving each of the 4 voice states a distinct silhouette readable from across the room.

## Context

The existing `/` page renders a single particle sphere (`CoreScene`) that changes hue + activity per state. Reviewers said hue alone is not enough — recognition from across the room requires silhouette/shape change.

`/v2` is a clone of `/` that swaps the shared particle sphere for an **anatomical morph**: each of the 4 states is a fundamentally different shape (sphere → torus → lattice → concentric rings). Voice plumbing (Gemini Live direct, `useGeminiLive`) is reused unchanged.

## Architecture

```
app/v2/page.tsx              — route entry (cloned from app/page.tsx)
components/three/CoreSceneV2 — particle scene with 4 shape generators
lib/shapesV2.ts              — pure shape position generators
```

`CoreScene` and `lib/shapes.ts` are NOT modified. `/v2` is fully additive.

## Shape Generators (`lib/shapesV2.ts`)

Each generator is a pure function `(i, n, t) → {x, y, z}` for particle index `i` of `n` total at time `t`.

| State | Generator | Geometry | Notes |
|---|---|---|---|
| `neutral` | `sphereTight` | unit sphere, r=0.55 | Compact, all particles near surface, no spike radii. |
| `listening` | `torus` | XZ-plane torus, R=1.2, r=0.18 | Distribute by `(u, v) = (i/n, hash(i))`. |
| `thinking` | `latticeCube` | 3×3×3 cube nodes + 12 edges | Particles assigned to nodes (clusters) or edge-paths (chains). Tilted by 15° around X. |
| `speaking` | `pulseRings` | 5 concentric XY rings, radii 0.4..1.4 | Particles distributed per ring by `i % 5`. Each ring's radius modulated by `ttsLevel` + time. |

Generators export a single `shapeV2(state, i, n, t) → vec3` dispatcher used by the scene.

## CoreSceneV2 (`components/three/CoreSceneV2.tsx`)

R3F Canvas + single `THREE.InstancedMesh` of N particles (default 9000, same as current scene).

**Per-frame loop:**
1. Read `state` + `level` props.
2. Compute `morphT` (tweened 0→1 on state change via GSAP).
3. For each particle `i`:
   - `prev = shapeV2(stateRef.previous, i, n, t)`
   - `next = shapeV2(state, i, n, t)`
   - `target = lerp(prev, next, easeInOut(morphT))`
   - Lerp current position toward `target` (smooth, ~0.12 factor).
   - Apply state-specific micro-motion (see below).
   - Apply per-state hue (HSL) → `setColorAt`.

**State entry effects:**
- On state change, GSAP tweens:
  - `morphT: 0 → 1` over 700ms `power2.inOut`
  - `hueT: prev → next` over 700ms `power2.inOut`
  - `scalePulse: 1 → 1.08 → 1` over 80+220ms `power2.out` (gentle "punch-in")

**Micro-motion per state** (within the shape, after morph completes):
- `neutral`: very slow drift (Math.sin(time*0.4 + i*0.01) * 0.005). No spikes. No activity.
- `listening`: torus breathes (R modulates ±5% over 2s sine). Particles slowly orbit `+u` direction.
- `thinking`: full structure rotates 8s/turn on the tilted axis. Each node-cluster pulses (radius * (1 + 0.06*sin(time*2 + nodeIdx))).
- `speaking`: ring radii expand outward in waves (`radius += sin(time*3 - ringIdx*0.6) * 0.04`) AND scale with `level` (audio amplitude from `ttsLevel`). New ring "births" from center on each TTS chunk boundary (detected via level rising-edge).

**Camera:** `[0, 0, 4.5]`, fov 38 — same as `CoreScene`.

## State plumbing

`/v2` reuses `useGeminiLive`:
- `state: CoreState` → drives shape selection
- `ttsLevel: number` → drives `speaking` ring expansion + sphere shimmer
- `enabled / connecting / error` → drive the same button states as `/`

No new hooks. No new API routes.

## Visual mapping

| State | Hue (HSL h) | Primary color | Reticle accent |
|---|---|---|---|
| neutral | 0.48 (dim teal) | rgba(70,231,255,0.5) | dim cyan |
| listening | 0.52 (cyan) | #46e7ff | bright cyan |
| thinking | 0.72 (violet) | #b59cff | violet |
| speaking | 0.10 (amber) | #ffb547 | amber |

Hues exist in `CoreScene` already; `CoreSceneV2` reuses the same `stateHue` constants.

## Transitions (locked: Direct Morph)

- Particles slide from old shape positions to new shape positions in a single 700ms eased tween.
- Hue cross-fades over the same window.
- No dissolve, no scatter, no vortex.
- Choreography: `morphT` lerp is the dominant motion; hue and scale-pulse run in parallel.
- A particle never "snaps" — every transform is interpolated.

## Audio-reactive layer

- `speaking` ring radii scale with `ttsLevel` (RMS 0..1 from playback analyser).
- `listening` torus breath amplitude scales with mic-derived `level` (use `userSpeaking` boolean as gate, raw level for amplitude).
- Other states ignore audio (clean ambient motion).

## Out of scope (explicitly)

- Sound design (no SFX added)
- ScrollTrigger, scroll-driven anything
- Mobile-specific layout
- Modifying `/` page
- Modifying `CoreScene` or `lib/shapes.ts`
- Modifying `/jarvis` HUD page
- Persisting state between reloads

## Risks

- **Lattice shape may look like a static cube** — mitigation: tilt + slow rotation + per-node pulse.
- **Direct morph between very different topologies (sphere ↔ ring) can look gloopy mid-frame** — mitigation: 700ms is short enough that mid-frame is brief; particles take same-index pairing so motion is deterministic (no swarm chaos).
- **Speaking rings may look thin with 9000 particles spread across 5 rings** — mitigation: weight per-ring particle count by ring radius so outer rings are denser.

## Acceptance

- Visit `/v2`, press SPACE or click Wake Jarvis.
- Greet the agent. Watch the orb transition: neutral → listening → speaking → listening.
- Verify: each state is visually distinct from 6 feet from a 13" laptop.
- No snap-cuts during state changes.
- Hot-reload edits to `lib/shapesV2.ts` reshape the orb live.

## Files

- `app/v2/page.tsx` (new — ~340 lines, clone of `app/page.tsx`)
- `components/three/CoreSceneV2.tsx` (new — ~280 lines)
- `lib/shapesV2.ts` (new — ~120 lines)
