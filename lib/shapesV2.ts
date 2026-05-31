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
