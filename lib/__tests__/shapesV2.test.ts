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
  it("places every particle within r ≈ 0.62", () => {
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

describe("latticeCube (merkaba)", () => {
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
