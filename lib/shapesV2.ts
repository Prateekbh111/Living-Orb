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
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  out.x = clamp(rx);
  out.y = clamp(ry * ct - rz * st);
  out.z = clamp(ry * st + rz * ct);
};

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
