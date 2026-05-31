// lib/shapesV2.ts
// Pure position generators for /v2 anatomical morph orb.
// Each generator returns a 3D point for particle i of n at time t.

export type V2State = "neutral" | "listening" | "thinking" | "speaking";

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

export function hash01(i: number): number {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

// ---------------------------------------------------------------------------
// Polytope tables — vertices in unit space, edges as pairs of vertex indices.
// All vertices are scaled to fit within a target max radius.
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
  [1, 1, 1],   [1, 1, -1],   [1, -1, 1],   [1, -1, -1],
  [-1, 1, 1],  [-1, 1, -1],  [-1, -1, 1],  [-1, -1, -1],
  [0, INV_PHI, PHI],   [0, INV_PHI, -PHI],
  [0, -INV_PHI, PHI],  [0, -INV_PHI, -PHI],
  [INV_PHI, PHI, 0],   [INV_PHI, -PHI, 0],
  [-INV_PHI, PHI, 0],  [-INV_PHI, -PHI, 0],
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

export const sphereTight: ShapeFn = (out, i, n /* , t */) => {
  placeOnPolytope(out, i, n, OCTA_V, OCTA_E);
};

export const torus: ShapeFn = (out, i, n, t) => {
  placeOnPolytope(out, i, n, ICOSA_V, ICOSA_E);
  const k = 1 + 0.05 * Math.sin(t * 0.9);
  const yaw = t * ((2 * Math.PI) / 12);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const x = out.x;
  const z = out.z;
  out.x = (x * c + z * s) * k;
  out.y = out.y * k;
  out.z = (-x * s + z * c) * k;
};

export const latticeCube: ShapeFn = (out, i, n, t) => {
  const useUp = (i & 1) === 0;
  const verts = useUp ? TETRA_V_UP : TETRA_V_DOWN;
  placeOnPolytope(out, Math.floor(i / 2), Math.floor(n / 2), verts, TETRA_E);

  const yaw = t * ((2 * Math.PI) / 6) * (useUp ? 1 : -1);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const x = out.x;
  const z = out.z;
  out.x = x * c + z * s;
  out.z = -x * s + z * c;

  const pulse = 1 + 0.06 * Math.sin(t * 2 + i * 0.31);
  out.x *= pulse;
  out.y *= pulse;
  out.z *= pulse;
};

export const pulseRings: ShapeFn = (out, i, n, t) => {
  placeOnPolytope(out, i, n, DODECA_V, DODECA_E);
  const pitch = t * ((2 * Math.PI) / 16);
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  const y = out.y;
  const z = out.z;
  out.y = y * c - z * s;
  out.z = y * s + z * c;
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
