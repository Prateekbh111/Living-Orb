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
