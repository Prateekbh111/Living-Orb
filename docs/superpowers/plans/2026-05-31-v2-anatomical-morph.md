# /v2 Anatomical Morph Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `/v2` voice orb that gives each of the 4 states a distinct silhouette (sphere → torus → lattice → rings), morphing smoothly between them, to score high on the rubric (State 30%, Transitions 20%, Craft 20%, Originality 20%, Works 10%).

**Architecture:** Three additive files. `lib/shapesV2.ts` exposes pure shape position functions. `components/three/CoreSceneV2.tsx` is an R3F scene that lerps particles between current and next shape using a GSAP-tweened morph progress. `app/v2/page.tsx` is a clone of `app/page.tsx` that swaps the scene only — voice plumbing (`useGeminiLive`) is reused unchanged. Nothing existing is modified.

**Tech Stack:** Next.js 16 (App Router), React 19, three.js + @react-three/fiber + drei, GSAP, Vitest (unit tests for the pure shape functions), TypeScript, Tailwind.

**Spec:** `docs/superpowers/specs/2026-05-31-v2-anatomical-morph-design.md`

---

## File map

- Create: `lib/shapesV2.ts` — pure shape generators + dispatcher
- Create: `lib/__tests__/shapesV2.test.ts` — vitest unit tests
- Create: `components/three/CoreSceneV2.tsx` — R3F particle scene with morph
- Create: `app/v2/page.tsx` — route, cloned from `app/page.tsx`, wires `CoreSceneV2`

No existing files modified.

---

## Task 1: Scaffold `lib/shapesV2.ts` types

**Files:**
- Create: `lib/shapesV2.ts`

- [ ] **Step 1: Create the file with shared types and empty dispatcher**

```ts
// lib/shapesV2.ts
// Pure position generators for /v2 anatomical morph orb.
// Each generator returns a 3D point for particle i of n at time t.

export type V2State = "neutral" | "listening" | "thinking" | "speaking";

export interface Vec3Out {
  x: number;
  y: number;
  z: number;
}

// Reusable scratch — caller passes one in to avoid GC during frame loop.
export type ShapeFn = (
  out: Vec3Out,
  i: number,
  n: number,
  t: number,
) => void;

// Cheap deterministic hash used by generators that need pseudo-random
// per-particle offsets. Keeps frame-to-frame identical so morph pairing
// stays deterministic.
export function hash01(i: number): number {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}
```

- [ ] **Step 2: Commit**

```bash
git add lib/shapesV2.ts
git commit -m "feat(v2): scaffold shape generator types"
```

---

## Task 2: `sphereTight` (neutral state)

**Files:**
- Modify: `lib/shapesV2.ts`
- Create: `lib/__tests__/shapesV2.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// lib/__tests__/shapesV2.test.ts
import { describe, it, expect } from "vitest";
import { sphereTight, type Vec3Out } from "../shapesV2";

describe("sphereTight", () => {
  it("places every particle on or inside r=0.55", () => {
    const out: Vec3Out = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 200; i++) {
      sphereTight(out, i, 200, 0);
      const r = Math.sqrt(out.x * out.x + out.y * out.y + out.z * out.z);
      expect(r).toBeLessThanOrEqual(0.5501);
    }
  });

  it("is deterministic for the same i", () => {
    const a: Vec3Out = { x: 0, y: 0, z: 0 };
    const b: Vec3Out = { x: 0, y: 0, z: 0 };
    sphereTight(a, 17, 200, 0);
    sphereTight(b, 17, 200, 0);
    expect(a).toEqual(b);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run lib/__tests__/shapesV2.test.ts
```
Expected: FAIL — `sphereTight is not a function`.

- [ ] **Step 3: Add the implementation to `lib/shapesV2.ts`**

```ts
// Append to lib/shapesV2.ts

const SPHERE_RADIUS = 0.55;

// Fibonacci-sphere distribution — uniform points on a sphere shell.
export const sphereTight: ShapeFn = (out, i, n /* , t */) => {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - (i / Math.max(1, n - 1)) * 2; // -1..1
  const radius = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = golden * i;
  out.x = Math.cos(theta) * radius * SPHERE_RADIUS;
  out.y = y * SPHERE_RADIUS;
  out.z = Math.sin(theta) * radius * SPHERE_RADIUS;
};
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run lib/__tests__/shapesV2.test.ts
```
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/shapesV2.ts lib/__tests__/shapesV2.test.ts
git commit -m "feat(v2): sphereTight shape (neutral)"
```

---

## Task 3: `torus` (listening state)

**Files:**
- Modify: `lib/shapesV2.ts`
- Modify: `lib/__tests__/shapesV2.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `lib/__tests__/shapesV2.test.ts`:

```ts
import { torus } from "../shapesV2";

describe("torus", () => {
  it("constrains particles to the XZ ring band (R=1.2, r=0.18)", () => {
    const out: Vec3Out = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 200; i++) {
      torus(out, i, 200, 0);
      const rXZ = Math.sqrt(out.x * out.x + out.z * out.z);
      // distance from the ring centerline to the particle (in 3D)
      const dRing = Math.sqrt((rXZ - 1.2) * (rXZ - 1.2) + out.y * out.y);
      expect(dRing).toBeLessThanOrEqual(0.181);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run lib/__tests__/shapesV2.test.ts
```
Expected: FAIL — `torus is not exported`.

- [ ] **Step 3: Add the implementation**

```ts
// Append to lib/shapesV2.ts

const TORUS_R = 1.2;
const TORUS_r = 0.18;

export const torus: ShapeFn = (out, i, n, t) => {
  const u = (i / Math.max(1, n)) * Math.PI * 2; // around major ring
  // hash so the minor ring angle is per-particle stable
  const v = hash01(i) * Math.PI * 2;
  // gentle breathing: ±5% major radius based on time
  const R = TORUS_R * (1 + 0.05 * Math.sin(t * 0.9));
  const rxz = R + TORUS_r * Math.cos(v);
  out.x = rxz * Math.cos(u);
  out.y = TORUS_r * Math.sin(v);
  out.z = rxz * Math.sin(u);
};
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run lib/__tests__/shapesV2.test.ts
```
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/shapesV2.ts lib/__tests__/shapesV2.test.ts
git commit -m "feat(v2): torus shape (listening)"
```

---

## Task 4: `latticeCube` (thinking state)

**Files:**
- Modify: `lib/shapesV2.ts`
- Modify: `lib/__tests__/shapesV2.test.ts`

- [ ] **Step 1: Write the failing test**

Append:

```ts
import { latticeCube } from "../shapesV2";

describe("latticeCube", () => {
  it("places every particle inside the rotated [-0.8, 0.8] cube AABB", () => {
    const out: Vec3Out = { x: 0, y: 0, z: 0 };
    // Rotation only by X-axis tilt of 15°, so AABB in Y/Z expands a bit.
    // Use a comfortable bound of 1.0 to allow tilt + tiny jitter.
    for (let i = 0; i < 27 * 4; i++) {
      latticeCube(out, i, 27 * 4, 0);
      expect(Math.abs(out.x)).toBeLessThanOrEqual(1.0);
      expect(Math.abs(out.y)).toBeLessThanOrEqual(1.0);
      expect(Math.abs(out.z)).toBeLessThanOrEqual(1.0);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run lib/__tests__/shapesV2.test.ts
```
Expected: FAIL — `latticeCube is not exported`.

- [ ] **Step 3: Add the implementation**

```ts
// Append to lib/shapesV2.ts

const LATTICE_HALF = 0.8;
const LATTICE_TILT = (15 * Math.PI) / 180;

// 27 corner+face+center nodes (3x3x3).
function latticeNode(idx: number): { x: number; y: number; z: number } {
  const ix = idx % 3;
  const iy = Math.floor(idx / 3) % 3;
  const iz = Math.floor(idx / 9) % 3;
  return {
    x: (ix - 1) * LATTICE_HALF,
    y: (iy - 1) * LATTICE_HALF,
    z: (iz - 1) * LATTICE_HALF,
  };
}

export const latticeCube: ShapeFn = (out, i, n, t) => {
  // Each node gets a cluster of particles; small jitter around the node.
  const nodeIdx = i % 27;
  const p = latticeNode(nodeIdx);

  // tiny per-particle offset so the node is a soft cluster, not a singular dot
  const h1 = hash01(i + 1) - 0.5;
  const h2 = hash01(i + 31) - 0.5;
  const h3 = hash01(i + 61) - 0.5;
  const jitter = 0.06;

  let x = p.x + h1 * jitter;
  let y = p.y + h2 * jitter;
  let z = p.z + h3 * jitter;

  // gentle radial pulse per node — 6% over a 2s sine
  const pulse = 1 + 0.06 * Math.sin(t * 2 + nodeIdx);
  x *= pulse;
  y *= pulse;
  z *= pulse;

  // 15° tilt around X-axis + slow rotation around tilted Y (8s/turn)
  const yaw = t * ((2 * Math.PI) / 8);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const rx = x * cy + z * sy;
  const rz = -x * sy + z * cy;
  const ry = y;

  const ct = Math.cos(LATTICE_TILT);
  const st = Math.sin(LATTICE_TILT);
  out.x = rx;
  out.y = ry * ct - rz * st;
  out.z = ry * st + rz * ct;
};
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run lib/__tests__/shapesV2.test.ts
```
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/shapesV2.ts lib/__tests__/shapesV2.test.ts
git commit -m "feat(v2): latticeCube shape (thinking)"
```

---

## Task 5: `pulseRings` (speaking state)

**Files:**
- Modify: `lib/shapesV2.ts`
- Modify: `lib/__tests__/shapesV2.test.ts`

- [ ] **Step 1: Write the failing test**

Append:

```ts
import { pulseRings } from "../shapesV2";

describe("pulseRings", () => {
  it("constrains particles to the XY plane (|z| ≈ 0)", () => {
    const out: Vec3Out = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 500; i++) {
      pulseRings(out, i, 500, 0);
      expect(Math.abs(out.z)).toBeLessThanOrEqual(0.1);
    }
  });

  it("places particles within outer ring radius 1.6 (radius 1.4 + wave + jitter)", () => {
    const out: Vec3Out = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 500; i++) {
      pulseRings(out, i, 500, 0);
      const r = Math.sqrt(out.x * out.x + out.y * out.y);
      expect(r).toBeLessThanOrEqual(1.6);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run lib/__tests__/shapesV2.test.ts
```
Expected: FAIL — `pulseRings is not exported`.

- [ ] **Step 3: Add the implementation**

```ts
// Append to lib/shapesV2.ts

const RING_RADII = [0.4, 0.65, 0.9, 1.15, 1.4];
const RING_THICKNESS = 0.06;
const RING_COUNT = RING_RADII.length;

export const pulseRings: ShapeFn = (out, i, n, t) => {
  const ringIdx = i % RING_COUNT;
  const baseR = RING_RADII[ringIdx];

  // even angular distribution within the ring's quota of particles
  const perRing = Math.ceil(n / RING_COUNT);
  const ringSlot = Math.floor(i / RING_COUNT);
  const theta = (ringSlot / Math.max(1, perRing)) * Math.PI * 2;

  // radial wave: outward ripple, phase-shifted per ring
  const wave = Math.sin(t * 3 - ringIdx * 0.6) * 0.04;
  const jitter = (hash01(i) - 0.5) * RING_THICKNESS;
  const r = baseR + wave + jitter;

  out.x = Math.cos(theta) * r;
  out.y = Math.sin(theta) * r;
  out.z = (hash01(i + 7) - 0.5) * 0.06; // thin disk depth
};
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run lib/__tests__/shapesV2.test.ts
```
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/shapesV2.ts lib/__tests__/shapesV2.test.ts
git commit -m "feat(v2): pulseRings shape (speaking)"
```

---

## Task 6: Dispatcher `shapeV2()`

**Files:**
- Modify: `lib/shapesV2.ts`
- Modify: `lib/__tests__/shapesV2.test.ts`

- [ ] **Step 1: Write the failing test**

Append:

```ts
import { shapeV2 } from "../shapesV2";

describe("shapeV2 dispatcher", () => {
  it("delegates to the right generator per state", () => {
    const a: Vec3Out = { x: 0, y: 0, z: 0 };
    const b: Vec3Out = { x: 0, y: 0, z: 0 };

    shapeV2(a, "neutral", 5, 200, 0);
    sphereTight(b, 5, 200, 0);
    expect(a).toEqual(b);

    shapeV2(a, "listening", 5, 200, 0);
    torus(b, 5, 200, 0);
    expect(a).toEqual(b);

    shapeV2(a, "thinking", 5, 200, 0);
    latticeCube(b, 5, 200, 0);
    expect(a).toEqual(b);

    shapeV2(a, "speaking", 5, 200, 0);
    pulseRings(b, 5, 200, 0);
    expect(a).toEqual(b);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run lib/__tests__/shapesV2.test.ts
```
Expected: FAIL — `shapeV2 is not exported`.

- [ ] **Step 3: Add the implementation**

```ts
// Append to lib/shapesV2.ts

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

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run lib/__tests__/shapesV2.test.ts
```
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/shapesV2.ts lib/__tests__/shapesV2.test.ts
git commit -m "feat(v2): shapeV2 state dispatcher"
```

---

## Task 7: `CoreSceneV2` — particle mesh + morph loop

**Files:**
- Create: `components/three/CoreSceneV2.tsx`

(No unit tests — R3F + WebGL not unit-testable in vitest jsdom. We verify via manual `/v2` smoke in the final task.)

- [ ] **Step 1: Create the component**

```tsx
// components/three/CoreSceneV2.tsx
"use client";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import gsap from "gsap";
import { shapeV2, type V2State } from "@/lib/shapesV2";

const PARTICLE_COUNT = 9000;

// HSL hue per state (0..1). Matches CoreScene's palette.
const STATE_HUE: Record<V2State, number> = {
  neutral: 0.48,
  listening: 0.52,
  thinking: 0.72,
  speaking: 0.10,
};

interface SwarmProps {
  state: V2State;
  level: number;
}

function Swarm({ state, level }: SwarmProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  // Tween state — mutated by GSAP, read each frame.
  const morph = useRef({ t: 1 }); // 0..1, 1 = fully on `state`
  const hue = useRef({ v: STATE_HUE[state] });
  const scalePulse = useRef({ v: 1 });
  const prevStateRef = useRef<V2State>(state);

  // Scratch
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const prev = useMemo(() => ({ x: 0, y: 0, z: 0 }), []);
  const next = useMemo(() => ({ x: 0, y: 0, z: 0 }), []);

  // Position lerp buffer so particles don't snap when shape function output jumps.
  const positions = useMemo(() => {
    const arr = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] = 0;
      arr[i + 1] = 0;
      arr[i + 2] = 0;
    }
    return arr;
  }, []);

  // On state change: tween morph 0→1, hue cross-fade, brief scale-pulse.
  useEffect(() => {
    const prevState = prevStateRef.current;
    if (prevState === state) return;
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
      { v: 1.08, duration: 0.08, ease: "power2.out",
        onComplete: () => {
          gsap.to(scalePulse.current, { v: 1, duration: 0.22, ease: "power2.out" });
        },
      },
    );

    // Track previous state on the ref so the frame loop can sample its position.
    (Swarm as unknown as { _prev?: V2State })._prev = prevState;
  }, [state]);

  // We need a separate ref to remember the previous state for sampling each frame
  // (useEffect mutation order is fine; render runs before the effect, but morph stays 1
  // until effect runs, so we never sample stale prev on the first render frame).
  const prevStateForFrame = useRef<V2State>(state);
  useEffect(() => {
    return () => {
      prevStateForFrame.current = state;
    };
  }, [state]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const time = clock.elapsedTime;
    const t = morph.current.t;
    const fromState = prevStateForFrame.current;
    const toState = state;
    const sc = scalePulse.current.v;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      shapeV2(prev, fromState, i, PARTICLE_COUNT, time);
      shapeV2(next, toState, i, PARTICLE_COUNT, time);

      // ease in/out morph blend
      const e = t * t * (3 - 2 * t); // smoothstep
      const tx = prev.x + (next.x - prev.x) * e;
      const ty = prev.y + (next.y - prev.y) * e;
      const tz = prev.z + (next.z - prev.z) * e;

      // smooth current → target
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

      // light shimmer brightness from per-particle hash
      const lightness = 0.45 + 0.15 * Math.sin(time * 2 + i);
      color.setHSL(hue.current.v, 0.75, Math.max(0.15, Math.min(0.85, lightness)));
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, PARTICLE_COUNT]}>
      <tetrahedronGeometry args={[0.012, 0]} />
      <meshBasicMaterial vertexColors toneMapped={false} />
    </instancedMesh>
  );
}

interface CoreSceneV2Props {
  state: V2State;
  level: number;
}

export function CoreSceneV2({ state, level }: CoreSceneV2Props) {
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

- [ ] **Step 2: Commit**

```bash
git add components/three/CoreSceneV2.tsx
git commit -m "feat(v2): CoreSceneV2 particle scene with morph"
```

---

## Task 8: Audio-reactive layer (speaking ring expansion + listening breath)

**Files:**
- Modify: `components/three/CoreSceneV2.tsx`

Use the `level` prop (already passed) inside `Swarm`'s frame loop to scale particle positions when speaking and bump torus breath when listening.

- [ ] **Step 1: Replace the frame loop body with audio-aware version**

Replace the entire `useFrame(...)` block in `components/three/CoreSceneV2.tsx` with:

```tsx
  // smoothed level so amplitude scaling doesn't twitch
  const smoothLevel = useRef({ v: 0 });

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const time = clock.elapsedTime;
    const t = morph.current.t;
    const fromState = prevStateForFrame.current;
    const toState = state;
    const sc = scalePulse.current.v;

    // smooth audio level
    smoothLevel.current.v += (level - smoothLevel.current.v) * 0.2;
    const lvl = smoothLevel.current.v;

    // Per-state position scaling driven by audio:
    //   speaking: rings expand outward up to +14%
    //   listening: torus breathes wider up to +6%
    //   neutral/thinking: no audio reaction
    let posScale = 1;
    if (toState === "speaking") posScale = 1 + lvl * 0.14;
    else if (toState === "listening") posScale = 1 + lvl * 0.06;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      shapeV2(prev, fromState, i, PARTICLE_COUNT, time);
      shapeV2(next, toState, i, PARTICLE_COUNT, time);

      const e = t * t * (3 - 2 * t); // smoothstep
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
```

- [ ] **Step 2: Commit**

```bash
git add components/three/CoreSceneV2.tsx
git commit -m "feat(v2): audio-reactive ring expansion + listening breath"
```

---

## Task 9: Clone `/app/page.tsx` → `/app/v2/page.tsx`

**Files:**
- Read: `app/page.tsx`
- Create: `app/v2/page.tsx`

- [ ] **Step 1: Copy file as-is so the route mirrors `/`**

```bash
mkdir -p app/v2
cp app/page.tsx app/v2/page.tsx
```

- [ ] **Step 2: Commit the unmodified copy as a clean checkpoint**

```bash
git add app/v2/page.tsx
git commit -m "chore(v2): clone / page as starting point for /v2"
```

---

## Task 10: Wire `CoreSceneV2` into `/v2`

**Files:**
- Modify: `app/v2/page.tsx`

- [ ] **Step 1: Swap the scene import**

In `app/v2/page.tsx`, find the dynamic import block. It currently looks like:

```tsx
const CoreScene = dynamic(
  () => import("@/components/three/CoreScene").then((m) => m.CoreScene),
  { ssr: false },
);
```

Replace with:

```tsx
const CoreSceneV2 = dynamic(
  () => import("@/components/three/CoreSceneV2").then((m) => m.CoreSceneV2),
  { ssr: false },
);
```

- [ ] **Step 2: Swap the JSX usage**

Find this block in `app/v2/page.tsx`:

```tsx
        <CoreScene state={state} level={level} shape={shape} dynamicFn={voice.dynamicFn} />
```

Replace with:

```tsx
        <CoreSceneV2 state={state} level={level} />
```

- [ ] **Step 3: Remove the now-unused `shape` and `setShape` state**

`CoreSceneV2` takes no `shape` prop. In `app/v2/page.tsx`, find:

```tsx
import { DEFAULT_SHAPE, type ShapeParams } from "@/lib/shapes";
```

Remove it.

Then find:

```tsx
  const [shape, setShape] = useState<ShapeParams>(DEFAULT_SHAPE);
```

Remove it.

If `app/v2/page.tsx` has a `<DevPanel shape={shape} onChange={setShape} ... />` block, remove that block too (the DevPanel is shape-specific; keeping it would require a v2 dev panel which is out of scope).

- [ ] **Step 4: Verify it compiles**

In a terminal where `npm run dev` is already running:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/v2
```
Expected: `200`

Then check the dev log tail:

```bash
tail -5 /tmp/zivon-next.log
```
Expected: a successful `GET /v2 200` line, no red error stack.

- [ ] **Step 5: Commit**

```bash
git add app/v2/page.tsx
git commit -m "feat(v2): wire CoreSceneV2 into /v2 route"
```

---

## Task 11: Manual visual acceptance

**Files:** none.

This is a checklist, not code.

- [ ] **Step 1: Open the route**

In a browser tab visit `http://localhost:3000/v2`.

- [ ] **Step 2: Verify each state has a distinct silhouette**

Press SPACE (or click "Wake Jarvis"). Watch the orb transition through:
- `neutral` — compact sphere, dim teal, almost still.
- `listening` — flat horizontal ring (torus), bright cyan, gentle breathing.
- `thinking` — boxy lattice cube, violet, slowly rotating on a tilt.
- `speaking` — concentric flat rings, amber, ripples expanding with the agent's voice.

If any two states look the same from 6 feet away, file a follow-up (e.g., crank the contrast on the offender's color or boost its motion amplitude).

- [ ] **Step 3: Verify no snap-cuts during transitions**

Each transition should take ~700ms and look like a smooth slide. No frame should appear where the swarm jumps instantly to a new arrangement.

- [ ] **Step 4: Verify audio reactivity**

While the agent is replying, the speaking rings should ripple outward more strongly on louder syllables. While you speak, the listening torus should widen slightly.

- [ ] **Step 5: Verify `/` still works unchanged**

Visit `http://localhost:3000/`. The original sphere should look exactly as before. No accidental breakage.

- [ ] **Step 6: Commit the plan + spec link in CHANGELOG if one exists**

Skip if there's no CHANGELOG. Otherwise:

```bash
git add CHANGELOG.md
git commit -m "docs(v2): note anatomical morph orb at /v2"
```

---

## Self-Review notes (already applied)

- All four state shapes have a task with code (Tasks 2-5).
- Dispatcher binds state→generator (Task 6).
- Morph + hue cross-fade + scale-pulse all in Task 7 (matches spec's "Direct Morph 700ms ease").
- Audio reactivity in Task 8 covers both `speaking` ring expansion and `listening` breath.
- `/` page untouched throughout.
- Names consistent: `shapeV2`, `CoreSceneV2`, `V2State` everywhere.
- No `TBD` / `TODO` strings in the plan.
