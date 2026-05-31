import { describe, it, expect } from "vitest";
import { latestNumeric, latestNonZero, extractFrame, QUERY_IDS } from "./kpiExtractors";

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

describe("latestNonZero", () => {
  it("walks back past trailing-zero rows to find a real value", () => {
    const rows = [
      { Month: "2026-03", mau: 67899 },
      { Month: "2026-04", mau: 0 },
      { Month: "2026-05", mau: 0 },
    ];
    expect(latestNonZero(rows, ["mau"])).toBe(67899);
  });

  it("returns null when every value is null or zero", () => {
    expect(
      latestNonZero(
        [{ Month: "2026-04", mau: 0 }, { Month: "2026-05", mau: null }],
        ["mau"],
      ),
    ).toBeNull();
  });

  it("falls back through candidate columns per row before walking back", () => {
    const rows = [
      { Month: "2026-04", mau: 0, MAU: 42 },
      { Month: "2026-03", mau: 100 },
    ];
    // Latest row's `mau` is 0 but its `MAU` is 42 — return that.
    expect(latestNonZero(rows, ["mau", "MAU"])).toBe(42);
  });
});

describe("extractFrame", () => {
  it("populates frame from real-shaped cached docs, skipping trailing zero periods", () => {
    const docs = [
      {
        queryId: QUERY_IDS.engagementDauWauMau,
        rows: [
          { Month: "2025-02", "App Open MAU": 29613, "DAU/MAU": 9.1, "WAU/MAU": 37.6, "Time Spent/DAU": 12.7, "Paid Users": 81577 },
          { Month: "2026-03", "App Open MAU": 67899, "DAU/MAU": 16.3, "WAU/MAU": 38.0, "Time Spent/DAU": 16.5, "Paid Users": 169617 },
          { Month: "2026-04", "App Open MAU": 0,     "DAU/MAU": 16.2, "WAU/MAU": 39.0, "Time Spent/DAU": 16.4, "Paid Users": 167838 },
          { Month: "2026-05", "App Open MAU": 0,     "DAU/MAU": 9.2,  "WAU/MAU": 40.8, "Time Spent/DAU": 16.5, "Paid Users": 80324 },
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
    // MAU walks back past the two zero months to 2026-03.
    expect(frame.mau).toBe(67899);
    // Ratios + Paid Users + Time/DAU on latest month with non-zero value.
    expect(frame.dau_mau).toBe(9.2);
    expect(frame.wau_mau).toBe(40.8);
    expect(frame.time_spent_per_dau).toBe(16.5);
    expect(frame.paid_users).toBe(80324);
    // W1 skips the latest week's zero, lands on 2025-08-11.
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
