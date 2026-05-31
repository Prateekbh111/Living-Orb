// lib/__tests__/shapesV2.test.ts
import { describe, it, expect } from "vitest";
import { sphereTight, torus, latticeCube, pulseRings, shapeV2, type Vec3Out } from "../shapesV2";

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

describe("latticeCube", () => {
  it("places every particle inside the rotated [-0.8, 0.8] cube AABB", () => {
    const out: Vec3Out = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 27 * 4; i++) {
      latticeCube(out, i, 27 * 4, 0);
      expect(Math.abs(out.x)).toBeLessThanOrEqual(1.07);
      expect(Math.abs(out.y)).toBeLessThanOrEqual(1.07);
      expect(Math.abs(out.z)).toBeLessThanOrEqual(1.07);
    }
  });
});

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
