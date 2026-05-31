import { describe, it, expect } from "vitest";
import { latestNumeric, extractFrame, QUERY_IDS } from "./kpiExtractors";

describe("latestNumeric", () => {
  it("returns null for empty rows", () => {
    expect(latestNumeric([], ["mau"])).toBeNull();
  });

  it("picks the last row when no date column is present", () => {
    expect(latestNumeric([{ mau: 100 }, { mau: 200 }, { mau: 300 }], ["mau"])).toBe(300);
  });

  it("picks the row with the newest date-like column", () => {
    const rows = [
      { date: "2026-01-01", mau: 100 },
      { date: "2026-03-01", mau: 300 },
      { date: "2026-02-01", mau: 200 },
    ];
    expect(latestNumeric(rows, ["mau"])).toBe(300);
  });

  it("recognizes Month_, _Month, week_ date columns", () => {
    expect(
      latestNumeric(
        [
          { Month_: "2025-12", v: 1 },
          { Month_: "2026-05", v: 2 },
          { Month_: "2026-01", v: 3 },
        ],
        ["v"],
      ),
    ).toBe(2);
    expect(
      latestNumeric(
        [
          { _Month: "2025-04", v: 1 },
          { _Month: "2026-03", v: 2 },
        ],
        ["v"],
      ),
    ).toBe(2);
    expect(
      latestNumeric(
        [
          { week_: "2025-08-11", v: 1 },
          { week_: "2025-03-24", v: 2 },
        ],
        ["v"],
      ),
    ).toBe(1);
  });

  it("falls back through candidate columns", () => {
    expect(latestNumeric([{ MAU: 500 }], ["mau", "MAU"])).toBe(500);
  });

  it("returns null when no candidate column matches", () => {
    expect(latestNumeric([{ foo: 1 }], ["mau"])).toBeNull();
  });

  it("returns null when matched value is non-numeric", () => {
    expect(latestNumeric([{ mau: "n/a" }], ["mau"])).toBeNull();
  });

  it("treats null/undefined values as missing and tries next candidate", () => {
    expect(latestNumeric([{ mau: null, MAU: 42 }], ["mau", "MAU"])).toBe(42);
  });
});

describe("extractFrame", () => {
  it("populates frame from real-shaped cached docs", () => {
    const docs = [
      {
        queryId: QUERY_IDS.engagementDauWauMau,
        rows: [
          { Month: "2025-02", "App Open MAU": 29613, "DAU/MAU": 9.1, "WAU/MAU": 37.6, "Time Spent/DAU": 12.7, "Paid Users": 81577 },
          { Month: "2026-05", "App Open MAU": 30000, "DAU/MAU": 9.2, "WAU/MAU": 40.8, "Time Spent/DAU": 16.5, "Paid Users": 80324 },
        ],
      },
      {
        queryId: QUERY_IDS.retentionWowAppOpen,
        rows: [
          { week_: "2025-08-11", w1_users: 60.66, paid_users: 10883 },
          { week_: "2025-03-24", w1_users: 40.32, paid_users: 9970 },
        ],
      },
    ];
    const frame = extractFrame(docs);
    expect(frame.mau).toBe(30000);
    expect(frame.dau_mau).toBe(9.2);
    expect(frame.wau_mau).toBe(40.8);
    expect(frame.time_spent_per_dau).toBe(16.5);
    expect(frame.paid_users).toBe(80324);
    expect(frame.w1_retention).toBe(60.66);
    expect(typeof frame.t).toBe("number");
  });

  it("returns null fields when a query is missing", () => {
    const frame = extractFrame([]);
    expect(frame.mau).toBeNull();
    expect(frame.w1_retention).toBeNull();
  });

  it("returns null fields when expected columns are absent", () => {
    const frame = extractFrame([
      { queryId: QUERY_IDS.engagementDauWauMau, rows: [{ foo: 1 }] },
    ]);
    expect(frame.mau).toBeNull();
    expect(frame.dau_mau).toBeNull();
  });
});
