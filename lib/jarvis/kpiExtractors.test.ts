import { describe, it, expect } from "vitest";
import { latestNumeric } from "./kpiExtractors";

describe("latestNumeric", () => {
  it("returns null for empty rows", () => {
    expect(latestNumeric([], ["mau"])).toBeNull();
  });

  it("picks the last row when no date column is present", () => {
    const rows = [{ mau: 100 }, { mau: 200 }, { mau: 300 }];
    expect(latestNumeric(rows, ["mau"])).toBe(300);
  });

  it("picks the row with the newest date-like column", () => {
    const rows = [
      { date: "2026-01-01", mau: 100 },
      { date: "2026-03-01", mau: 300 },
      { date: "2026-02-01", mau: 200 },
    ];
    expect(latestNumeric(rows, ["mau"])).toBe(300);
  });

  it("falls back through candidate columns", () => {
    const rows = [{ MAU: 500 }];
    expect(latestNumeric(rows, ["mau", "MAU"])).toBe(500);
  });

  it("returns null when no candidate column matches", () => {
    const rows = [{ foo: 1 }];
    expect(latestNumeric(rows, ["mau"])).toBeNull();
  });

  it("returns null when matched value is non-numeric", () => {
    const rows = [{ mau: "n/a" }];
    expect(latestNumeric(rows, ["mau"])).toBeNull();
  });

  it("treats null/undefined values as missing and tries next candidate", () => {
    const rows = [{ mau: null, MAU: 42 }];
    expect(latestNumeric(rows, ["mau", "MAU"])).toBe(42);
  });
});
