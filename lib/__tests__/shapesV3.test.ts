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
