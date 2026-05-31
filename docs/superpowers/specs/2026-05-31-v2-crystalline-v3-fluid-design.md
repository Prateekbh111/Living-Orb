# /v2 Crystalline + /v3 Fluid + State Hysteresis

**Status:** Design approved 2026-05-31
**Goal:** Two distinct voice-orb aesthetics — `/v2` crystalline polytopes, `/v3` fluid blobs — plus fix the listening↔neutral ping-pong while the user speaks.

## Context

`/v2` already exists with sphere/torus/lattice/rings shapes; user dislikes them. They want them replaced with sacred-geometry polytopes. `/v3` is a new route with fluid/organic blob aesthetics. Independently, the page-level state derivation drops `listening → neutral` whenever `userSpeaking=false`; brief amplitude dips between words cause flicker. Hysteresis on `userSpeaking` is the agreed fix.

## Architecture

```
app/v2/page.tsx                — unchanged (still uses CoreSceneV2)
app/v3/page.tsx                — new (clone of app/v2/page.tsx, swaps scene)
components/three/CoreSceneV2.tsx — unchanged (consumes new shape data)
components/three/CoreSceneV3.tsx — new (mirrors V2 but uses shapeV3)
lib/shapesV2.ts                — REWRITTEN: 4 polytope generators
lib/shapesV3.ts                — new: 4 blob generators
lib/__tests__/shapesV2.test.ts — REWRITTEN: bounds for new shapes
lib/__tests__/shapesV3.test.ts — new
hooks/useGeminiLive.ts         — hysteresis on userSpeaking
```

`/` and `/jarvis` untouched. CoreSceneV2.tsx structure unchanged — it already calls `shapeV2(out, state, i, n, t)`, so swapping generator bodies is enough.

## Hysteresis fix (`hooks/useGeminiLive.ts`)

Currently the mic worklet callback sets `setUserSpeaking(peak > 1500)` every ~50ms chunk, with no hangover or hysteresis. Replace with:

- Trigger threshold: peak > 2500 → mark as speaking now
- Release threshold: peak < 1000 → only consider release
- Hangover: 350ms — once `userSpeaking=true`, stay true until 350ms has passed since the last trigger-crossing
- Implementation uses module-local refs `lastLoudAtRef` (timestamp) so React re-renders only fire on actual flip

Effect: pauses between words don't flicker. Silence longer than 350ms returns to false.

## `/v2` — Crystalline Polytopes (`lib/shapesV2.ts`)

Each generator is still `(out, i, n, t) => void`. Shared edge-particle distribution:

```
edgeFrac = 0.8  // 80% of particles ride edges
glowFrac = 0.2  // 20% cluster near vertices as glow
```

For a polytope with V vertices and E edges:
- particles 0..floor(n*edgeFrac) → edge-particles: edgeIdx = i % E; pick the two endpoint vertices; param u = (i / E) mod 1 maps along the edge; tiny perpendicular jitter
- particles floor(n*edgeFrac)..n → vertex-cluster: vertIdx = (i - edgeStart) % V; small Gaussian jitter (σ=0.04) around the vertex

### neutral — octahedron
- 6 vertices: ±X, ±Y, ±Z scaled by 0.55
- 12 edges
- No animated rotation, very slight breathing (±1.5%)

### listening — icosahedron
- 12 vertices using golden ratio φ. Standard icosa coords scaled to fit inside r≈1.0:
  ```
  φ = (1+√5)/2
  unscaled verts: (0, ±1, ±φ), (±1, ±φ, 0), (±φ, 0, ±1)
  scale = 0.85 / φ  → keep max coord ≈ 0.85*φ/φ = 0.85
  ```
- 30 edges. Breathing scale ±5% over 2s sine.
- Slow Y rotation 12s/turn.

### thinking — merkaba (two interpenetrating tetrahedra)
- Upward tetra: (0,1,0), (√(8/9),-1/3,0), (-√(2/9),-1/3,√(2/3)), (-√(2/9),-1/3,-√(2/3)) scaled to 0.9
- Downward tetra: reflect upward tetra through origin
- 8 vertices total, 12 edges total (6 per tetra; they don't share edges)
- Upward tetra rotates +Y at 2π/6s; downward rotates -Y at 2π/6s — counter-rotation
- Each vertex pulses radius * (1 + 0.06*sin(t*2 + vertIdx))

### speaking — dodecahedron
- 20 vertices, 30 edges, using golden-ratio standard coords scaled to r≈0.95
- Slow X rotation 16s/turn
- Per-face flash driven by `level`: vertices brighten when `level > 0.15`
- Position scaling driven by audio handled by CoreSceneV2 (already in place from Task 8 of v1 plan)

## `/v3` — Fluid Organic (`lib/shapesV3.ts`)

Pure Gaussian particle clouds — no edges, no hard surfaces.

### neutral — single soft blob
- Center (0,0,0). Each particle: position = unit-Gaussian × 0.45.
- No motion beyond the lerp-toward-target.

### listening — stretched ellipsoid
- Center (0,0,0). Per-axis sigma (rx=0.9, ry=0.4, rz=0.4) using Gaussian × per-axis sigma.
- Breathing: rx oscillates ±10% with t.

### thinking — 3 orbiting blobs
- Three centers on a tilted triangle (radius 0.55, 120° apart, tilted 20° around X)
- Centers rotate around origin at 2π/6s
- Particle clusters: i mod 3 → cluster index. Position = blobCenter + Gaussian × 0.22
- As blobs orbit, they appear to merge/split

### speaking — undulating lobe
- Spherical base of r=0.6
- Radial displacement: `r += 0.18 * sin(3θ + t*4)` where θ is particle azimuth
- Audio-reactive: scale `r` by `(1 + level*0.25)`
- Slow Y rotation 10s/turn

Particle distribution uses Box-Muller for Gaussian samples seeded by `hash01(i)`, `hash01(i+997)`, `hash01(i+1993)` for deterministic per-particle positions.

## CoreSceneV3 (`components/three/CoreSceneV3.tsx`)

Identical to `CoreSceneV2` except imports `shapeV3` from `lib/shapesV3.ts` and uses `V3State` type alias (same string union as `V2State`). Hue table reused. Morph timing reused (700ms, smoothstep). Audio reactivity reused.

To keep things DRY: actually take the same component file and just template the shape function. But keeping them separate is cheaper to reason about and the file is only ~150 lines. Accept the duplication for clarity.

## `/v3` page (`app/v3/page.tsx`)

Copy of `app/v2/page.tsx` with two-line diff:
- `import { CoreSceneV2 }` → `import { CoreSceneV3 }`
- `<CoreSceneV2 ... />` → `<CoreSceneV3 ... />`

Same `useGeminiLive` hook, same UI chrome, same button.

## Out of scope

- Modifying `/` or `/jarvis`
- Sound design
- Per-vertex face shading (just particle brightness)
- Replacing the underlying instanced-mesh / GSAP morph machinery
- Removing the `shapeV2` dispatcher signature (keep stable so CoreSceneV2 needs no edits)

## Risks

- **Polytope generator size**: 20-vert dodecahedron + 30-edge tables is verbose. Mitigation: encode tables as flat arrays, helper to expand once per render.
- **Particle assignment between morph source/target may put a sphere-cluster index next to an edge-particle in the target shape**, causing visual smearing. Mitigation: distribution is index-stable, and 700ms morph is short — accept.
- **Hysteresis can mask genuine 500ms silence pauses**. User explicitly chose "smooth threshold, keep ping-pong" — this is the design intent.

## Acceptance

- `/v2` shows octa → icosa → merkaba → dodeca per state, recognizable from across the room.
- `/v3` shows blob → stretched lobe → 3 orbiting blobs → undulating lobe per state.
- While the user speaks normal sentences, the orb stays in `listening` continuously — no flicker to `neutral` between words.
- 350ms+ of silence does drop to neutral (still ping-pong logic, just smoothed).
- All shape-generator unit tests pass.
- `/` looks identical to before.

## Files summary

- Modify: `hooks/useGeminiLive.ts` (~15 lines added, ~5 modified)
- Modify: `lib/shapesV2.ts` (rewrite the 4 generators + shared helpers, ~250 lines)
- Modify: `lib/__tests__/shapesV2.test.ts` (rewrite assertions for new shapes)
- Create: `lib/shapesV3.ts` (~180 lines)
- Create: `lib/__tests__/shapesV3.test.ts` (~80 lines)
- Create: `components/three/CoreSceneV3.tsx` (~180 lines, near-clone of V2)
- Create: `app/v3/page.tsx` (clone of `app/v2/page.tsx` with 2 swaps)
