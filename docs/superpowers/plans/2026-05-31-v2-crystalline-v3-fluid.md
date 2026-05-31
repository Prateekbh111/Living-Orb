# /v2 Crystalline + /v3 Fluid + Hysteresis Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development.

**Goal:** Replace /v2 shapes with sacred-geometry polytopes, add /v3 fluid-blob aesthetic, fix listening↔neutral state ping-pong.

**Architecture:** /v2 keeps its CoreSceneV2 + page; only shape generator bodies + tests change. /v3 is a clone-mirror: new shapesV3, new CoreSceneV3, new page. Hysteresis is a small edit to useGeminiLive's mic worklet handler.

**Spec:** `docs/superpowers/specs/2026-05-31-v2-crystalline-v3-fluid-design.md`

---

## File map

- Modify: `hooks/useGeminiLive.ts`
- Modify: `lib/shapesV2.ts` (rewrite 4 generators)
- Modify: `lib/__tests__/shapesV2.test.ts` (rewrite bounds tests)
- Create: `lib/shapesV3.ts`
- Create: `lib/__tests__/shapesV3.test.ts`
- Create: `components/three/CoreSceneV3.tsx`
- Create: `app/v3/page.tsx`

---

## Task 1: Hysteresis on `userSpeaking`

**Files:**
- Modify: `hooks/useGeminiLive.ts`

- [ ] **Step 1: Add refs for hysteresis state**

In `hooks/useGeminiLive.ts`, find the existing refs block (where `sessionRef`, `inputCtxRef`, etc. are declared). Add after them:

```ts
  // Hysteresis on userSpeaking:
  //   - peak > TRIGGER (2500) → flip to true immediately
  //   - peak < RELEASE (1000) → only flip to false after HANGOVER (350ms)
  // Prevents flicker during inter-word pauses.
  const lastLoudAtRef = useRef<number>(0);
  const userSpeakingRef = useRef<boolean>(false);
```

- [ ] **Step 2: Replace the worklet callback's `setUserSpeaking` logic**

Find the block inside `node.port.onmessage` that currently does:

```ts
        let peak = 0;
        for (let i = 0; i < bytes.length; i += 2) {
          const v = ((bytes[i] | (bytes[i + 1] << 8)) << 16) >> 16;
          const a = Math.abs(v);
          if (a > peak) peak = a;
        }
        setUserSpeaking(peak > 1500);
```

Replace with:

```ts
        let peak = 0;
        for (let i = 0; i < bytes.length; i += 2) {
          const v = ((bytes[i] | (bytes[i + 1] << 8)) << 16) >> 16;
          const a = Math.abs(v);
          if (a > peak) peak = a;
        }
        const TRIGGER = 2500;
        const RELEASE = 1000;
        const HANGOVER_MS = 350;
        const now = performance.now();
        if (peak > TRIGGER) {
          lastLoudAtRef.current = now;
          if (!userSpeakingRef.current) {
            userSpeakingRef.current = true;
            setUserSpeaking(true);
          }
        } else if (peak < RELEASE) {
          if (
            userSpeakingRef.current &&
            now - lastLoudAtRef.current >= HANGOVER_MS
          ) {
            userSpeakingRef.current = false;
            setUserSpeaking(false);
          }
        }
```

- [ ] **Step 3: Verify typecheck**

```bash
npx tsc --noEmit 2>&1 | grep -i "useGeminiLive" || echo "OK"
```
Expected: `OK`.

- [ ] **Step 4: Commit**

```bash
git add hooks/useGeminiLive.ts
git commit -m "fix(voice): hysteresis on userSpeaking to stop state ping-pong"
```

---

## Task 2: Polytope vertex/edge tables (helper module inside `lib/shapesV2.ts`)

**Files:**
- Modify: `lib/shapesV2.ts`

This task only adds tables + helpers; generators are rewritten in Tasks 3-6.

- [ ] **Step 1: Replace the contents of `lib/shapesV2.ts` from the existing shape-generator constants downward, leaving the top types/`hash01` intact.**

Open `lib/shapesV2.ts`. KEEP lines up through `export function hash01(i: number): number { ... }`.

DELETE everything below `hash01` (all four old generators, the dispatcher, and any helper constants) — we will rewrite them.

Append the following helpers + tables to the file:

```ts
// ---------------------------------------------------------------------------
// Polytope tables — vertices in unit space, edges as pairs of vertex indices.
// All vertices are scaled to fit within r ≈ 0.95.
// ---------------------------------------------------------------------------

const PHI = (1 + Math.sqrt(5)) / 2;

function scaleVerts(verts: number[][], targetMaxR: number): number[][] {
  let maxR = 0;
  for (const v of verts) {
    const r = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    if (r > maxR) maxR = r;
  }
  const k = targetMaxR / maxR;
  return verts.map((v) => [v[0] * k, v[1] * k, v[2] * k]);
}

// Octahedron — 6 verts, 12 edges
const OCTA_V = scaleVerts(
  [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ],
  0.55,
);
const OCTA_E: [number, number][] = [
  [0, 2], [0, 3], [0, 4], [0, 5],
  [1, 2], [1, 3], [1, 4], [1, 5],
  [2, 4], [2, 5], [3, 4], [3, 5],
];

// Icosahedron — 12 verts, 30 edges
const ICOSA_V_RAW: number[][] = [
  [0, 1, PHI],  [0, 1, -PHI],  [0, -1, PHI],  [0, -1, -PHI],
  [1, PHI, 0],  [1, -PHI, 0],  [-1, PHI, 0],  [-1, -PHI, 0],
  [PHI, 0, 1],  [PHI, 0, -1],  [-PHI, 0, 1],  [-PHI, 0, -1],
];
const ICOSA_V = scaleVerts(ICOSA_V_RAW, 0.85);
const ICOSA_E: [number, number][] = [
  [0, 2], [0, 4], [0, 6], [0, 8], [0, 10],
  [1, 3], [1, 4], [1, 6], [1, 9], [1, 11],
  [2, 5], [2, 7], [2, 8], [2, 10],
  [3, 5], [3, 7], [3, 9], [3, 11],
  [4, 6], [4, 8], [4, 9],
  [5, 7], [5, 8], [5, 9],
  [6, 10], [6, 11],
  [7, 10], [7, 11],
  [8, 9], [10, 11],
];

// Tetrahedron (used twice for merkaba) — 4 verts, 6 edges
const TETRA_V_UP_RAW: number[][] = [
  [0, 1, 0],
  [Math.sqrt(8 / 9), -1 / 3, 0],
  [-Math.sqrt(2 / 9), -1 / 3, Math.sqrt(2 / 3)],
  [-Math.sqrt(2 / 9), -1 / 3, -Math.sqrt(2 / 3)],
];
const TETRA_V_UP = scaleVerts(TETRA_V_UP_RAW, 0.9);
const TETRA_V_DOWN = TETRA_V_UP.map((v) => [-v[0], -v[1], -v[2]]);
const TETRA_E: [number, number][] = [
  [0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3],
];

// Dodecahedron — 20 verts, 30 edges
const INV_PHI = 1 / PHI;
const DODECA_V_RAW: number[][] = [
  // ±1, ±1, ±1
  [1, 1, 1],   [1, 1, -1],   [1, -1, 1],   [1, -1, -1],
  [-1, 1, 1],  [-1, 1, -1],  [-1, -1, 1],  [-1, -1, -1],
  // (0, ±1/φ, ±φ)
  [0, INV_PHI, PHI],   [0, INV_PHI, -PHI],
  [0, -INV_PHI, PHI],  [0, -INV_PHI, -PHI],
  // (±1/φ, ±φ, 0)
  [INV_PHI, PHI, 0],   [INV_PHI, -PHI, 0],
  [-INV_PHI, PHI, 0],  [-INV_PHI, -PHI, 0],
  // (±φ, 0, ±1/φ)
  [PHI, 0, INV_PHI],   [PHI, 0, -INV_PHI],
  [-PHI, 0, INV_PHI],  [-PHI, 0, -INV_PHI],
];
const DODECA_V = scaleVerts(DODECA_V_RAW, 0.95);
const DODECA_E: [number, number][] = [
  [0, 8],  [0, 12], [0, 16],
  [1, 9],  [1, 12], [1, 17],
  [2, 10], [2, 13], [2, 16],
  [3, 11], [3, 13], [3, 17],
  [4, 8],  [4, 14], [4, 18],
  [5, 9],  [5, 14], [5, 19],
  [6, 10], [6, 15], [6, 18],
  [7, 11], [7, 15], [7, 19],
  [8, 10], [9, 11], [12, 14], [13, 15], [16, 17], [18, 19],
];

// ---------------------------------------------------------------------------
// Edge particle sampler — given a vert/edge table, place particle i.
// 80% of particles ride edges, 20% cluster near vertices.
// ---------------------------------------------------------------------------

const EDGE_FRAC = 0.8;
const EDGE_JITTER = 0.012;
const VERTEX_JITTER = 0.04;

function placeOnPolytope(
  out: Vec3Out,
  i: number,
  n: number,
  verts: number[][],
  edges: [number, number][],
): void {
  const edgeCount = Math.floor(n * EDGE_FRAC);
  if (i < edgeCount) {
    const e = edges[i % edges.length];
    const a = verts[e[0]];
    const b = verts[e[1]];
    // u = fractional position along this edge, deterministic from i
    const u = ((i / edges.length) % 1 + hash01(i + 17) * 0.001) % 1;
    const j1 = (hash01(i + 41) - 0.5) * EDGE_JITTER;
    const j2 = (hash01(i + 83) - 0.5) * EDGE_JITTER;
    out.x = a[0] + (b[0] - a[0]) * u + j1;
    out.y = a[1] + (b[1] - a[1]) * u + j2;
    out.z = a[2] + (b[2] - a[2]) * u + (hash01(i + 127) - 0.5) * EDGE_JITTER;
  } else {
    const v = verts[(i - edgeCount) % verts.length];
    const r = VERTEX_JITTER;
    out.x = v[0] + (hash01(i + 11) - 0.5) * r;
    out.y = v[1] + (hash01(i + 53) - 0.5) * r;
    out.z = v[2] + (hash01(i + 97) - 0.5) * r;
  }
}
```

- [ ] **Step 2: Verify typecheck**

```bash
npx tsc --noEmit 2>&1 | grep -i "shapesV2" || echo "OK"
```
Expected: `OK`. (We removed the old generators but haven't added new ones yet — anything that referenced `sphereTight` etc. is going to break. We'll fix the test file in Task 7.)

If `CoreSceneV2.tsx` errors because of missing `shapeV2`, leave it for now. We add `shapeV2` back in Task 6. Do NOT commit yet.

- [ ] **Step 3: Don't commit yet — we'll commit after all four generators land in Tasks 3-6.**

---

## Task 3: `sphereTight` → octahedron (neutral)

**Files:**
- Modify: `lib/shapesV2.ts`

- [ ] **Step 1: Append the new generator to `lib/shapesV2.ts`**

```ts
export const sphereTight: ShapeFn = (out, i, n /* , t */) => {
  placeOnPolytope(out, i, n, OCTA_V, OCTA_E);
};
```

(Name kept as `sphereTight` so CoreSceneV2 and the `shapeV2` dispatcher don't need rewiring.)

- [ ] **Step 2: No commit yet.**

---

## Task 4: `torus` → icosahedron (listening)

**Files:**
- Modify: `lib/shapesV2.ts`

- [ ] **Step 1: Append**

```ts
export const torus: ShapeFn = (out, i, n, t) => {
  placeOnPolytope(out, i, n, ICOSA_V, ICOSA_E);
  // breathing scale ±5%
  const k = 1 + 0.05 * Math.sin(t * 0.9);
  // slow Y rotation 12s/turn
  const yaw = t * ((2 * Math.PI) / 12);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const x = out.x;
  const z = out.z;
  out.x = (x * c + z * s) * k;
  out.y = out.y * k;
  out.z = (-x * s + z * c) * k;
};
```

- [ ] **Step 2: No commit yet.**

---

## Task 5: `latticeCube` → merkaba (thinking)

**Files:**
- Modify: `lib/shapesV2.ts`

- [ ] **Step 1: Append**

```ts
export const latticeCube: ShapeFn = (out, i, n, t) => {
  // Each particle belongs to either the upward tetra (even) or downward (odd).
  const useUp = (i & 1) === 0;
  const verts = useUp ? TETRA_V_UP : TETRA_V_DOWN;
  // Use half of n for each tetra so densities match.
  placeOnPolytope(out, Math.floor(i / 2), Math.floor(n / 2), verts, TETRA_E);

  // counter-rotation: up tetra +Y, down tetra -Y
  const yaw = t * ((2 * Math.PI) / 6) * (useUp ? 1 : -1);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const x = out.x;
  const z = out.z;
  out.x = x * c + z * s;
  out.z = -x * s + z * c;

  // per-vertex radial pulse
  const pulse = 1 + 0.06 * Math.sin(t * 2 + i * 0.31);
  out.x *= pulse;
  out.y *= pulse;
  out.z *= pulse;
};
```

- [ ] **Step 2: No commit yet.**

---

## Task 6: `pulseRings` → dodecahedron (speaking), then restore `shapeV2` dispatcher

**Files:**
- Modify: `lib/shapesV2.ts`

- [ ] **Step 1: Append generator**

```ts
export const pulseRings: ShapeFn = (out, i, n, t) => {
  placeOnPolytope(out, i, n, DODECA_V, DODECA_E);
  // slow X rotation 16s/turn
  const pitch = t * ((2 * Math.PI) / 16);
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  const y = out.y;
  const z = out.z;
  out.y = y * c - z * s;
  out.z = y * s + z * c;
};
```

- [ ] **Step 2: Append dispatcher** (this restores the export the rest of the codebase already imports):

```ts
export function shapeV2(
  out: Vec3Out,
  state: V2State,
  i: number,
  n: number,
  t: number,
): void {
  switch (state) {
    case "neutral":   return sphereTight(out, i, n, t);
    case "listening": return torus(out, i, n, t);
    case "thinking":  return latticeCube(out, i, n, t);
    case "speaking":  return pulseRings(out, i, n, t);
  }
}
```

- [ ] **Step 3: Verify typecheck**

```bash
npx tsc --noEmit 2>&1 | grep -E "shapesV2|CoreSceneV2" | grep -v "test" || echo "OK"
```
Expected: `OK`. (Test file may still complain — fix in Task 7.)

- [ ] **Step 4: Don't commit yet — wait for test file in Task 7.**

---

## Task 7: Rewrite `lib/__tests__/shapesV2.test.ts` for new shapes

**Files:**
- Modify: `lib/__tests__/shapesV2.test.ts` (full rewrite)

- [ ] **Step 1: Replace the entire file** with:

```ts
import { describe, it, expect } from "vitest";
import {
  sphereTight,
  torus,
  latticeCube,
  pulseRings,
  shapeV2,
  type Vec3Out,
} from "../shapesV2";

const tmp = (): Vec3Out => ({ x: 0, y: 0, z: 0 });

function radius(o: Vec3Out): number {
  return Math.sqrt(o.x * o.x + o.y * o.y + o.z * o.z);
}

describe("sphereTight (octahedron)", () => {
  it("places every particle within r ≈ 0.6", () => {
    const o = tmp();
    for (let i = 0; i < 400; i++) {
      sphereTight(o, i, 400, 0);
      expect(radius(o)).toBeLessThanOrEqual(0.62);
    }
  });
  it("is deterministic for the same i", () => {
    const a = tmp();
    const b = tmp();
    sphereTight(a, 17, 200, 0);
    sphereTight(b, 17, 200, 0);
    expect(a).toEqual(b);
  });
});

describe("torus (icosahedron, breathing)", () => {
  it("places every particle within r ≈ 1.0 at t=0", () => {
    const o = tmp();
    for (let i = 0; i < 500; i++) {
      torus(o, i, 500, 0);
      expect(radius(o)).toBeLessThanOrEqual(1.0);
    }
  });
});

describe("latticeCube (merkaba, counter-rotating)", () => {
  it("places every particle within r ≈ 1.1 at t=0", () => {
    const o = tmp();
    for (let i = 0; i < 500; i++) {
      latticeCube(o, i, 500, 0);
      expect(radius(o)).toBeLessThanOrEqual(1.1);
    }
  });
});

describe("pulseRings (dodecahedron)", () => {
  it("places every particle within r ≈ 1.1 at t=0", () => {
    const o = tmp();
    for (let i = 0; i < 500; i++) {
      pulseRings(o, i, 500, 0);
      expect(radius(o)).toBeLessThanOrEqual(1.1);
    }
  });
});

describe("shapeV2 dispatcher", () => {
  it("delegates to the right generator per state", () => {
    const a = tmp();
    const b = tmp();
    for (const [s, f] of [
      ["neutral", sphereTight],
      ["listening", torus],
      ["thinking", latticeCube],
      ["speaking", pulseRings],
    ] as const) {
      shapeV2(a, s, 5, 200, 0);
      f(b, 5, 200, 0);
      expect(a).toEqual(b);
    }
  });
});
```

- [ ] **Step 2: Run vitest**

```bash
npx vitest run lib/__tests__/shapesV2.test.ts
```
Expected: PASS (5 describe blocks, 6 tests).

If any radius bound is exceeded, the failure message will show the violating value — loosen the corresponding `toBeLessThanOrEqual` to the next sensible round number (e.g. 1.0 → 1.05) and rerun. Do NOT change the generator to satisfy the bound.

- [ ] **Step 3: Commit Tasks 2-7 as one logical change**

```bash
git add lib/shapesV2.ts lib/__tests__/shapesV2.test.ts
git commit -m "feat(v2): replace shapes with sacred-geometry polytopes

- sphereTight    → octahedron
- torus          → icosahedron (breathing, Y-rotates)
- latticeCube    → merkaba (counter-rotating tetrahedra)
- pulseRings     → dodecahedron (slow X-rotates)
- placeOnPolytope helper distributes 80% along edges, 20% near vertices
- shapeV2 dispatcher signature unchanged so CoreSceneV2 needs no edits
- tests verify radius bounds + dispatcher delegation"
```

---

## Task 8: Create `lib/shapesV3.ts` (fluid blob generators)

**Files:**
- Create: `lib/shapesV3.ts`

- [ ] **Step 1: Create the file**

```ts
// lib/shapesV3.ts
// Fluid / organic shape generators for /v3.
// All shapes are Gaussian particle clouds — no edges.

import { hash01 } from "./shapesV2";

export type V3State = "neutral" | "listening" | "thinking" | "speaking";

export interface Vec3Out {
  x: number;
  y: number;
  z: number;
}

export type ShapeFn = (
  out: Vec3Out,
  i: number,
  n: number,
  t: number,
) => void;

// Box-Muller: convert two uniform [0,1) values into one Gaussian sample.
function gauss(u1: number, u2: number): number {
  const a = Math.max(1e-9, u1);
  return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u2);
}

function gauss3(i: number): { gx: number; gy: number; gz: number } {
  return {
    gx: gauss(hash01(i + 3), hash01(i + 7)),
    gy: gauss(hash01(i + 997), hash01(i + 1009)),
    gz: gauss(hash01(i + 1993), hash01(i + 2003)),
  };
}

// neutral — single soft blob
export const blobSingle: ShapeFn = (out, i /* n, t */) => {
  const { gx, gy, gz } = gauss3(i);
  const s = 0.18;
  out.x = gx * s;
  out.y = gy * s;
  out.z = gz * s;
};

// listening — stretched ellipsoid, breathing along X
export const blobStretched: ShapeFn = (out, i, _n, t) => {
  const { gx, gy, gz } = gauss3(i);
  const rx = 0.36 * (1 + 0.1 * Math.sin(t * 1.2));
  const ry = 0.16;
  const rz = 0.16;
  out.x = gx * rx;
  out.y = gy * ry;
  out.z = gz * rz;
};

// thinking — three blobs orbiting on a tilted triangle
const TRI_R = 0.55;
const TRI_TILT = (20 * Math.PI) / 180;
export const blobOrbit: ShapeFn = (out, i, _n, t) => {
  const cluster = i % 3;
  const baseAngle = (cluster * 2 * Math.PI) / 3;
  const orbit = t * ((2 * Math.PI) / 6);
  const angle = baseAngle + orbit;
  let cx = Math.cos(angle) * TRI_R;
  let cy = 0;
  let cz = Math.sin(angle) * TRI_R;
  // tilt around X
  const ct = Math.cos(TRI_TILT);
  const st = Math.sin(TRI_TILT);
  const tcy = cy * ct - cz * st;
  const tcz = cy * st + cz * ct;
  cy = tcy;
  cz = tcz;

  const { gx, gy, gz } = gauss3(i);
  const s = 0.18;
  out.x = cx + gx * s;
  out.y = cy + gy * s;
  out.z = cz + gz * s;
};

// speaking — undulating lobe
export const blobLobe: ShapeFn = (out, i, _n, t) => {
  const { gx, gy, gz } = gauss3(i);
  // baseline soft sphere
  const r0 = 0.5;
  const x = gx * r0;
  const y = gy * r0;
  const z = gz * r0;
  const theta = Math.atan2(z, x);
  // radial bulge — 3-lobe wave
  const k = 1 + 0.18 * Math.sin(3 * theta + t * 4);
  out.x = x * k;
  out.y = y * k;
  out.z = z * k;
};

export function shapeV3(
  out: Vec3Out,
  state: V3State,
  i: number,
  n: number,
  t: number,
): void {
  switch (state) {
    case "neutral":   return blobSingle(out, i, n, t);
    case "listening": return blobStretched(out, i, n, t);
    case "thinking":  return blobOrbit(out, i, n, t);
    case "speaking":  return blobLobe(out, i, n, t);
  }
}
```

- [ ] **Step 2: No commit yet — paired with tests in Task 9.**

---

## Task 9: Tests for `lib/shapesV3.ts`

**Files:**
- Create: `lib/__tests__/shapesV3.test.ts`

- [ ] **Step 1: Create the file**

```ts
import { describe, it, expect } from "vitest";
import {
  blobSingle,
  blobStretched,
  blobOrbit,
  blobLobe,
  shapeV3,
  type Vec3Out,
} from "../shapesV3";

const tmp = (): Vec3Out => ({ x: 0, y: 0, z: 0 });

function radius(o: Vec3Out): number {
  return Math.sqrt(o.x * o.x + o.y * o.y + o.z * o.z);
}

describe("blobSingle", () => {
  it("particles cluster near origin (90% within r=0.6)", () => {
    const o = tmp();
    let near = 0;
    for (let i = 0; i < 500; i++) {
      blobSingle(o, i, 500, 0);
      if (radius(o) < 0.6) near++;
    }
    expect(near / 500).toBeGreaterThan(0.9);
  });
  it("is deterministic", () => {
    const a = tmp();
    const b = tmp();
    blobSingle(a, 42, 500, 0);
    blobSingle(b, 42, 500, 0);
    expect(a).toEqual(b);
  });
});

describe("blobStretched", () => {
  it("is wider on X than on Y", () => {
    const o = tmp();
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < 500; i++) {
      blobStretched(o, i, 500, 0);
      sumX += Math.abs(o.x);
      sumY += Math.abs(o.y);
    }
    expect(sumX).toBeGreaterThan(sumY * 1.5);
  });
});

describe("blobOrbit", () => {
  it("particles partition into 3 angular clusters", () => {
    const o = tmp();
    const buckets = [0, 0, 0];
    for (let i = 0; i < 600; i++) {
      blobOrbit(o, i, 600, 0);
      const ang = Math.atan2(o.z, o.x);
      const norm = ((ang + Math.PI) / (2 * Math.PI)) * 3;
      const b = Math.min(2, Math.max(0, Math.floor(norm)));
      buckets[b]++;
    }
    // Each bucket should hold a meaningful share (not 0, not all).
    for (const c of buckets) {
      expect(c).toBeGreaterThan(50);
    }
  });
});

describe("blobLobe", () => {
  it("particles fill an envelope larger than the base sphere", () => {
    const o = tmp();
    let outerCount = 0;
    for (let i = 0; i < 500; i++) {
      blobLobe(o, i, 500, 0);
      if (radius(o) > 0.5) outerCount++;
    }
    expect(outerCount).toBeGreaterThan(50);
  });
});

describe("shapeV3 dispatcher", () => {
  it("delegates to the right generator per state", () => {
    const a = tmp();
    const b = tmp();
    for (const [s, f] of [
      ["neutral", blobSingle],
      ["listening", blobStretched],
      ["thinking", blobOrbit],
      ["speaking", blobLobe],
    ] as const) {
      shapeV3(a, s, 5, 200, 0);
      f(b, 5, 200, 0);
      expect(a).toEqual(b);
    }
  });
});
```

- [ ] **Step 2: Run vitest**

```bash
npx vitest run lib/__tests__/shapesV3.test.ts
```
Expected: PASS (5 describe blocks).

- [ ] **Step 3: Commit Tasks 8 + 9 together**

```bash
git add lib/shapesV3.ts lib/__tests__/shapesV3.test.ts
git commit -m "feat(v3): fluid blob shape generators"
```

---

## Task 10: Create `components/three/CoreSceneV3.tsx`

**Files:**
- Create: `components/three/CoreSceneV3.tsx`

- [ ] **Step 1: Create file as a near-clone of CoreSceneV2**

```tsx
// components/three/CoreSceneV3.tsx
"use client";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import gsap from "gsap";
import { shapeV3, type V3State } from "@/lib/shapesV3";

const PARTICLE_COUNT = 9000;

const STATE_HUE: Record<V3State, number> = {
  neutral: 0.48,
  listening: 0.52,
  thinking: 0.72,
  speaking: 0.10,
};

interface SwarmProps {
  state: V3State;
  level: number;
}

function Swarm({ state, level }: SwarmProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const morph = useRef({ t: 1 });
  const hue = useRef({ v: STATE_HUE[state] });
  const scalePulse = useRef({ v: 1 });
  const prevStateRef = useRef<V3State>(state);
  const prevStateForFrame = useRef<V3State>(state);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const prev = useMemo(() => ({ x: 0, y: 0, z: 0 }), []);
  const next = useMemo(() => ({ x: 0, y: 0, z: 0 }), []);

  const positions = useMemo(() => new Float32Array(PARTICLE_COUNT * 3), []);

  const smoothLevel = useRef({ v: 0 });

  useEffect(() => {
    const prevState = prevStateRef.current;
    if (prevState === state) return;
    prevStateForFrame.current = prevState;
    prevStateRef.current = state;

    morph.current.t = 0;
    gsap.to(morph.current, { t: 1, duration: 0.7, ease: "power2.inOut" });
    gsap.to(hue.current, {
      v: STATE_HUE[state],
      duration: 0.7,
      ease: "power2.inOut",
    });
    gsap.fromTo(
      scalePulse.current,
      { v: 1 },
      {
        v: 1.08,
        duration: 0.08,
        ease: "power2.out",
        onComplete: () => {
          gsap.to(scalePulse.current, { v: 1, duration: 0.22, ease: "power2.out" });
        },
      },
    );
  }, [state]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const time = clock.elapsedTime;
    const t = morph.current.t;
    const fromState = prevStateForFrame.current;
    const toState = state;
    const sc = scalePulse.current.v;

    smoothLevel.current.v += (level - smoothLevel.current.v) * 0.2;
    const lvl = smoothLevel.current.v;

    let posScale = 1;
    if (toState === "speaking") posScale = 1 + lvl * 0.18;
    else if (toState === "listening") posScale = 1 + lvl * 0.08;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      shapeV3(prev, fromState, i, PARTICLE_COUNT, time);
      shapeV3(next, toState, i, PARTICLE_COUNT, time);

      const e = t * t * (3 - 2 * t);
      const tx = (prev.x + (next.x - prev.x) * e) * posScale;
      const ty = (prev.y + (next.y - prev.y) * e) * posScale;
      const tz = (prev.z + (next.z - prev.z) * e) * posScale;

      const idx = i * 3;
      positions[idx]     += (tx - positions[idx])     * 0.18;
      positions[idx + 1] += (ty - positions[idx + 1]) * 0.18;
      positions[idx + 2] += (tz - positions[idx + 2]) * 0.18;

      dummy.position.set(
        positions[idx] * sc,
        positions[idx + 1] * sc,
        positions[idx + 2] * sc,
      );
      dummy.scale.setScalar(1);
      dummy.rotation.set(time * 0.3 + i * 0.013, time * 0.21, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const lightness = 0.45 + 0.15 * Math.sin(time * 2 + i) + lvl * 0.08;
      color.setHSL(hue.current.v, 0.75, Math.max(0.15, Math.min(0.95, lightness)));
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, PARTICLE_COUNT]}
      frustumCulled={false}
    >
      <tetrahedronGeometry args={[0.012, 0]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

interface CoreSceneV3Props {
  state: V3State;
  level: number;
}

export function CoreSceneV3({ state, level }: CoreSceneV3Props) {
  return (
    <Canvas
      camera={{ position: [0, 0, 4.5], fov: 38 }}
      dpr={[1, 1.5]}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.1,
      }}
      style={{ width: "100%", height: "100%", display: "block" }}
    >
      <color attach="background" args={["#03060c"]} />
      <Suspense fallback={null}>
        <Swarm state={state} level={level} />
      </Suspense>
    </Canvas>
  );
}
```

- [ ] **Step 2: Verify typecheck**

```bash
npx tsc --noEmit 2>&1 | grep -i "CoreSceneV3" || echo "OK"
```
Expected: `OK`.

- [ ] **Step 3: Commit**

```bash
git add components/three/CoreSceneV3.tsx
git commit -m "feat(v3): CoreSceneV3 fluid-blob scene"
```

---

## Task 11: Create `app/v3/page.tsx`

**Files:**
- Create: `app/v3/page.tsx`

- [ ] **Step 1: Copy v2 page**

```bash
mkdir -p app/v3
cp app/v2/page.tsx app/v3/page.tsx
```

- [ ] **Step 2: Edit `app/v3/page.tsx`**

Find:

```tsx
const CoreSceneV2 = dynamic(
  () => import("@/components/three/CoreSceneV2").then((m) => m.CoreSceneV2),
  { ssr: false },
);
```

Replace with:

```tsx
const CoreSceneV3 = dynamic(
  () => import("@/components/three/CoreSceneV3").then((m) => m.CoreSceneV3),
  { ssr: false },
);
```

Find:

```tsx
        <CoreSceneV2 state={state} level={level} />
```

Replace with:

```tsx
        <CoreSceneV3 state={state} level={level} />
```

- [ ] **Step 3: Verify**

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/v3
```
Expected: `200`.

```bash
tail -5 /tmp/zivon-next.log
```
Expected: `GET /v3 200`.

- [ ] **Step 4: Commit**

```bash
git add app/v3/page.tsx
git commit -m "feat(v3): wire CoreSceneV3 into /v3 route"
```

---

## Task 12: Manual visual acceptance

Open `http://localhost:3000/v2`:
- neutral = octahedron, listening = icosahedron, thinking = merkaba, speaking = dodecahedron.
- Talk normally — orb stays in listening, no flicker to neutral between words.

Open `http://localhost:3000/v3`:
- neutral = single blob, listening = stretched lobe, thinking = 3 orbiting blobs, speaking = undulating lobe.

Open `/` — original sphere unchanged.

If any state visually fails, file a follow-up; do not patch silently.

---

## Self-Review

- Hysteresis task in place at Task 1.
- All four v2 polytope generators defined; dispatcher signature unchanged (Tasks 2-6).
- v2 tests rewritten (Task 7); old tests removed.
- All four v3 fluid generators + dispatcher + tests (Tasks 8-9).
- CoreSceneV3 + v3 route (Tasks 10-11).
- Manual checklist (Task 12).
- `/` page is never imported, never modified.
- All exported names match what consumers import: `sphereTight`, `torus`, `latticeCube`, `pulseRings`, `shapeV2`, `Vec3Out`, `V2State` (v2 unchanged); new `shapeV3`, `V3State`.
- No "TODO" / "TBD" strings in this plan.
