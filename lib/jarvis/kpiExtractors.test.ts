import { describe, it, expect } from "vitest";
import { latestNumeric, extractFrame } from "./kpiExtractors";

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

describe("extractFrame", () => {
  it("returns a fully-populated frame from cached docs", () => {
    const docs = [
      { slug: "engagement-dau-wau-mau", rows: [{ date: "2026-05-30", mau: 1000, dau: 250 }] },
      { slug: "retention-wow-app-open", rows: [{ date: "2026-05-30", w1: 42.5 }] },
      { slug: "green-share-weekly",     rows: [{ date: "2026-05-30", conversion_pct: 5.1 }] },
      { slug: "top-metrics-inr",        rows: [{ month: "2026-05-01", revenue_inr: 4200000 }] },
      { slug: "engagement-streaks-gt6", rows: [{ date: "2026-05-30", gt6_pct: 12.3 }] },
    ];
    const frame = extractFrame(docs);
    expect(frame.mau).toBe(1000);
    expect(frame.dau).toBe(250);
    expect(frame.w1_retention).toBe(42.5);
    expect(frame.conversion).toBe(5.1);
    expect(frame.revenue).toBe(4200000);
    expect(frame.streak).toBe(12.3);
    expect(typeof frame.t).toBe("number");
  });

  it("returns null fields when a slug is missing or extractor returns null", () => {
    const frame = extractFrame([
      { slug: "engagement-dau-wau-mau", rows: [{ foo: 1 }] },
    ]);
    expect(frame.mau).toBeNull();
    expect(frame.dau).toBeNull();
    expect(frame.w1_retention).toBeNull();
  });
});
