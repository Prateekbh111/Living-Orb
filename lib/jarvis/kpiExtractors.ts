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

function pickLatest(rows: Row[]): Row | null {
  if (rows.length === 0) return null;
  let bestIdx = rows.length - 1;
  let bestTs = rowDate(rows[bestIdx]);
  for (let i = 0; i < rows.length; i++) {
    const ts = rowDate(rows[i]);
    if (ts !== null && (bestTs === null || ts > bestTs)) {
      bestTs = ts;
      bestIdx = i;
    }
  }
  return rows[bestIdx];
}

export function latestNumeric(rows: Row[], candidates: string[]): number | null {
  const row = pickLatest(rows);
  if (!row) return null;
  for (const key of candidates) {
    const v = row[key];
    if (v === null || v === undefined) continue;
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isNaN(n) && Number.isFinite(n)) return n;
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
    mau: (rows) => latestNumeric(rows, ["App Open MAU"]),
    dau_mau: (rows) => latestNumeric(rows, ["DAU/MAU"]),
    wau_mau: (rows) => latestNumeric(rows, ["WAU/MAU"]),
    paid_users: (rows) => latestNumeric(rows, ["Paid Users"]),
    time_spent_per_dau: (rows) => latestNumeric(rows, ["Time Spent/DAU"]),
  },
  [QUERY_IDS.retentionWowAppOpen]: {
    w1_retention: (rows) => latestNumeric(rows, ["w1_users"]),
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
