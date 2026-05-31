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
