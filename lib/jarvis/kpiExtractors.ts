// lib/jarvis/kpiExtractors.ts
// Pure helpers + per-query extractors. Mongo docs are keyed by query_id (`_id`
// in the cached_queries collection), so extractors are keyed by query_id too.
// Field names below match the actual Redash row schemas probed on 2026-05-15.

import type { TelemetryFrame } from "./types";

export type Row = Record<string, unknown>;

const DATE_COLUMNS = [
  "date", "Date",
  "month", "Month", "Month_", "_Month",
  "week", "Week", "week_", "week_start", "week_start_date",
  "day", "period",
];

function rowDate(row: Row): number | null {
  for (const k of DATE_COLUMNS) {
    const v = row[k];
    if (typeof v === "string" || typeof v === "number") {
      const t = Date.parse(String(v));
      if (!Number.isNaN(t)) return t;
    }
  }
  return null;
}

// Sort rows newest-first by their date column. Rows without a recognizable
// date column are pushed to the end (treated as oldest).
function sortRowsLatestFirst(rows: Row[]): Row[] {
  return rows
    .map((r, i) => ({ r, i, ts: rowDate(r) }))
    .sort((a, b) => {
      if (a.ts === null && b.ts === null) return b.i - a.i; // fall back to array order
      if (a.ts === null) return 1;
      if (b.ts === null) return -1;
      return b.ts - a.ts;
    })
    .map((x) => x.r);
}

function pickNumericFromRow(row: Row, candidates: string[]): number | null {
  for (const key of candidates) {
    const v = row[key];
    if (v === null || v === undefined) continue;
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isNaN(n) && Number.isFinite(n)) return n;
  }
  return null;
}

export function latestNumeric(rows: Row[], candidates: string[]): number | null {
  const sorted = sortRowsLatestFirst(rows);
  if (sorted.length === 0) return null;
  return pickNumericFromRow(sorted[0], candidates);
}

// Like latestNumeric, but walks newest -> oldest skipping null AND zero
// values. Inside each row, tries each candidate column and accepts the first
// non-null non-zero value. Useful for Redash queries where the trailing
// period is present but not yet populated (value sits at 0 until the bucket
// closes).
export function latestNonZero(rows: Row[], candidates: string[]): number | null {
  const sorted = sortRowsLatestFirst(rows);
  for (const row of sorted) {
    for (const key of candidates) {
      const v = row[key];
      if (v === null || v === undefined) continue;
      const n = typeof v === "number" ? v : Number(v);
      if (Number.isNaN(n) || !Number.isFinite(n)) continue;
      if (n === 0) continue;
      return n;
    }
  }
  return null;
}

// Query IDs come from the Investor Dashboard catalog (zivon-core
// internal/api/investordashboard/queries.go). Don't change these — they're
// the Redash query primary keys.
export const QUERY_IDS = {
  engagementDauWauMau: 1809,
  retentionWowAppOpen: 1800,
} as const;

export const NEEDED_QUERY_IDS: number[] = Object.values(QUERY_IDS);

type Extractor = (rows: Row[]) => number | null;

// Per-query extractors. Each Redash query produces multiple KPIs.
export const extractorsByQueryId: Record<number, Record<keyof Omit<TelemetryFrame, "t">, Extractor> | Partial<Record<keyof Omit<TelemetryFrame, "t">, Extractor>>> = {
  [QUERY_IDS.engagementDauWauMau]: {
    // Trailing months (current month, recently-closed prior month) often have
    // 0 because the Redash job hasn't backfilled the bucket yet. Walk back to
    // the last non-zero period for the volume/ratio KPIs.
    mau: (rows) => latestNonZero(rows, ["App Open MAU"]),
    dau_mau: (rows) => latestNonZero(rows, ["DAU/MAU"]),
    wau_mau: (rows) => latestNonZero(rows, ["WAU/MAU"]),
    paid_users: (rows) => latestNonZero(rows, ["Paid Users"]),
    time_spent_per_dau: (rows) => latestNonZero(rows, ["Time Spent/DAU"]),
  },
  [QUERY_IDS.retentionWowAppOpen]: {
    // Same trailing-zero pattern: W1 cohort can't be computed until the week
    // is at least 1 week old. Skip leading zeros.
    w1_retention: (rows) => latestNonZero(rows, ["w1_users"]),
  },
};

export interface CachedDoc {
  queryId: number;
  rows: Row[];
}

export function extractFrame(docs: CachedDoc[]): TelemetryFrame {
  const frame: TelemetryFrame = {
    t: Date.now(),
    mau: null,
    dau_mau: null,
    wau_mau: null,
    w1_retention: null,
    paid_users: null,
    time_spent_per_dau: null,
  };
  const byId = new Map(docs.map((d) => [d.queryId, d]));
  for (const [idStr, fields] of Object.entries(extractorsByQueryId)) {
    const id = Number(idStr);
    const doc = byId.get(id);
    if (!doc) continue;
    for (const [field, fn] of Object.entries(fields)) {
      if (!fn) continue;
      (frame as unknown as Record<string, number | null>)[field] = fn(doc.rows);
    }
  }
  return frame;
}
