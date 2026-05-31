import type { TelemetryFrame } from "./types";

export type Row = Record<string, unknown>;

const DATE_COLUMNS = ["date", "Date", "month", "Month", "week", "Week", "week_start", "day", "period"];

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

type Extractor = (rows: Row[]) => number | null;

// IMPORTANT: candidate arrays below are placeholders. To be replaced with
// the exact column names from Redash, recorded in
// docs/superpowers/notes/2026-05-31-jarvis-redash-row-schemas.md when the
// Mongo probe step is run.
export const extractors: Record<string, Record<string, Extractor>> = {
  "engagement-dau-wau-mau": {
    mau: (rows) => latestNumeric(rows, ["mau", "MAU", "monthly_active_users"]),
    dau: (rows) => latestNumeric(rows, ["dau", "DAU", "daily_active_users"]),
  },
  "retention-wow-app-open": {
    w1_retention: (rows) => latestNumeric(rows, ["w1", "W1", "%_w1", "W1 %"]),
  },
  "green-share-weekly": {
    conversion: (rows) => latestNumeric(rows, ["conversion_pct", "% Conversion", "trial_to_paid"]),
  },
  "top-metrics-inr": {
    revenue: (rows) => latestNumeric(rows, ["revenue_inr", "Revenue", "mrr_inr"]),
  },
  "engagement-streaks-gt6": {
    streak: (rows) => latestNumeric(rows, ["gt6_pct", "Gt 6", "%_gt6"]),
  },
};

export interface CachedDoc {
  slug: string;
  rows: Row[];
}

export function extractFrame(docs: CachedDoc[]): TelemetryFrame {
  const frame: TelemetryFrame = {
    t: Date.now(),
    mau: null, dau: null, w1_retention: null,
    conversion: null, revenue: null, streak: null,
  };
  const bySlug = new Map(docs.map((d) => [d.slug, d]));
  for (const [slug, fields] of Object.entries(extractors)) {
    const doc = bySlug.get(slug);
    if (!doc) continue;
    for (const [field, fn] of Object.entries(fields)) {
      (frame as unknown as Record<string, number | null>)[field] = fn(doc.rows);
    }
  }
  return frame;
}
