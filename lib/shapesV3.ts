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

export const blobSingle: ShapeFn = (out, i /* n, t */) => {
  const { gx, gy, gz } = gauss3(i);
  const s = 0.18;
  out.x = gx * s;
  out.y = gy * s;
  out.z = gz * s;
};

export const blobStretched: ShapeFn = (out, i, _n, t) => {
  const { gx, gy, gz } = gauss3(i);
  const rx = 0.36 * (1 + 0.1 * Math.sin(t * 1.2));
  const ry = 0.16;
  const rz = 0.16;
  out.x = gx * rx;
  out.y = gy * ry;
  out.z = gz * rz;
};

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

export const blobLobe: ShapeFn = (out, i, _n, t) => {
  const { gx, gy, gz } = gauss3(i);
  const r0 = 0.5;
  const x = gx * r0;
  const y = gy * r0;
  const z = gz * r0;
  const theta = Math.atan2(z, x);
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
