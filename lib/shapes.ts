export type ShapeKind =
  | "sphere"
  | "torus"
  | "cube"
  | "helix"
  | "ring"
  | "galaxy"
  | "pyramid"
  | "heart";

export type ParticleKind =
  | "tetra"
  | "octa"
  | "icosa"
  | "box"
  | "sphere"
  | "plane";

export interface ShapeParams {
  kind: ShapeKind;
  scale: number;
  activity: number;
  complexity: number;
  separation: number;
  particleKind: ParticleKind;
  particleSize: number;
  particleSpin: number;
  particleBrightness: number;
  count: number;
  hueLock: boolean;
  hueOverride: number;
}

export const DEFAULT_SHAPE: ShapeParams = {
  kind: "sphere",
  scale: 1.2,
  activity: 2.6,
  complexity: 7.0,
  separation: 0,
  particleKind: "tetra",
  particleSize: 0.007,
  particleSpin: 0.6,
  particleBrightness: 1.0,
  count: 9000,
  hueLock: false,
  hueOverride: 0.52,
};

export const PARTICLE_KINDS: ParticleKind[] = [
  "tetra",
  "octa",
  "icosa",
  "box",
  "sphere",
  "plane",
];

export const SHAPE_KINDS: ShapeKind[] = [
  "sphere",
  "torus",
  "cube",
  "helix",
  "ring",
  "galaxy",
  "pyramid",
  "heart",
];

const GOLDEN = 1.61803398875;

// Returns (x,y,z) for particle i of total count on a unit-ish manifold.
// Caller multiplies by scale + fold modulation.
export function shapePoint(
  out: { x: number; y: number; z: number },
  kind: ShapeKind,
  i: number,
  count: number,
  time: number,
  complexity: number,
): void {
  const p = i / count;
  switch (kind) {
    case "sphere": {
      const cosVal = 1.0 - 2.0 * p;
      const theta = Math.acos(cosVal < -1 ? -1 : cosVal > 1 ? 1 : cosVal);
      const phi = (2.0 * Math.PI * i) / GOLDEN;
      const fold =
        0.75 + 0.25 * Math.sin(theta * complexity) * Math.cos(phi * complexity + time * 0.25);
      out.x = fold * Math.sin(theta) * Math.cos(phi);
      out.y = fold * Math.sin(theta) * Math.sin(phi);
      out.z = fold * Math.cos(theta);
      return;
    }
    case "torus": {
      const R = 1.0;
      const r = 0.38;
      const u = (2.0 * Math.PI * i) / GOLDEN;
      const v = 2.0 * Math.PI * p;
      const fold = 1.0 + 0.08 * Math.sin(u * complexity + time * 0.25);
      out.x = ((R + r * Math.cos(v)) * Math.cos(u)) * fold;
      out.y = r * Math.sin(v) * fold;
      out.z = ((R + r * Math.cos(v)) * Math.sin(u)) * fold;
      return;
    }
    case "cube": {
      // map i to one of 6 faces, then uniform on face
      const face = i % 6;
      // 2D quasi-random on face using golden-ratio sequence
      const a = (i * GOLDEN) % 1;
      const b = (i * GOLDEN * GOLDEN) % 1;
      const u = a * 2 - 1;
      const v = b * 2 - 1;
      const wobble = 1.0 + 0.04 * Math.sin(p * complexity * 2 + time * 0.3);
      switch (face) {
        case 0: out.x = 1; out.y = u; out.z = v; break;
        case 1: out.x = -1; out.y = u; out.z = v; break;
        case 2: out.x = u; out.y = 1; out.z = v; break;
        case 3: out.x = u; out.y = -1; out.z = v; break;
        case 4: out.x = u; out.y = v; out.z = 1; break;
        default: out.x = u; out.y = v; out.z = -1; break;
      }
      out.x *= wobble;
      out.y *= wobble;
      out.z *= wobble;
      return;
    }
    case "helix": {
      // Double helix
      const strand = i % 2 === 0 ? 0 : Math.PI;
      const t = p * Math.PI * 6; // 3 turns
      const r = 0.55;
      out.x = r * Math.cos(t + strand);
      out.y = (p - 0.5) * 2.4;
      out.z = r * Math.sin(t + strand);
      return;
    }
    case "ring": {
      const R = 1.0;
      const r = 0.06;
      const u = (2.0 * Math.PI * i) / GOLDEN;
      const v = 2.0 * Math.PI * p;
      out.x = (R + r * Math.cos(v)) * Math.cos(u);
      out.y = r * Math.sin(v);
      out.z = (R + r * Math.cos(v)) * Math.sin(u);
      return;
    }
    case "galaxy": {
      // Logarithmic spiral disc, 3 arms
      const arms = 3;
      const armIdx = i % arms;
      const armOffset = (armIdx * 2 * Math.PI) / arms;
      const t = Math.sqrt(p);
      const angle = t * complexity * 0.8 + armOffset + time * 0.05;
      const r = t * 1.2;
      const thick = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      out.x = r * Math.cos(angle);
      out.y = (thick - 0.5) * 0.12 * (1 - t * 0.5);
      out.z = r * Math.sin(angle);
      return;
    }
    case "pyramid": {
      // 4-sided pyramid: 4 triangular faces + base
      const face = i % 5;
      const a = (i * GOLDEN) % 1;
      const b = (i * GOLDEN * GOLDEN) % 1;
      // barycentric on triangle
      const s = a;
      const t = b * (1 - s);
      const w = 1 - s - t;
      const apex = { x: 0, y: 1, z: 0 };
      const c1 = { x: 1, y: -0.7, z: 1 };
      const c2 = { x: -1, y: -0.7, z: 1 };
      const c3 = { x: -1, y: -0.7, z: -1 };
      const c4 = { x: 1, y: -0.7, z: -1 };
      let A, B, C;
      switch (face) {
        case 0: A = apex; B = c1; C = c2; break;
        case 1: A = apex; B = c2; C = c3; break;
        case 2: A = apex; B = c3; C = c4; break;
        case 3: A = apex; B = c4; C = c1; break;
        default: A = c1; B = c2; C = c3; break;
      }
      out.x = A.x * s + B.x * t + C.x * w;
      out.y = A.y * s + B.y * t + C.y * w;
      out.z = A.z * s + B.z * t + C.z * w;
      return;
    }
    case "heart": {
      // Parametric heart (3D)
      const u = (2.0 * Math.PI * i) / GOLDEN;
      const v = Math.PI * p;
      const sinU = Math.sin(u);
      const cosU = Math.cos(u);
      const sinV = Math.sin(v);
      const cosV = Math.cos(v);
      const x = 16 * sinU * sinU * sinU;
      const y = 13 * cosU - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u);
      out.x = (x / 17) * sinV;
      out.y = (y / 17);
      out.z = (x / 17) * cosV;
      return;
    }
  }
}
