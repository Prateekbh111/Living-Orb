# Jarvis Real Metrics — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `useMockTelemetry` on `/jarvis` with real SpeakX KPIs read directly from MongoDB (collection `investor_dashboard_cached_queries` in the `speakx` org DB), preserving the existing LiveKit narration flow.

**Architecture:** Next.js server route opens a singleton `MongoClient`, reads 5 cached Redash query docs, runs slug-specific row→number extractors, returns a `TelemetryFrame`. A new `useRealTelemetry` hook polls every 15 min and exposes the same interface as `useMockTelemetry` so the page swap is a one-liner. Missing `MONGO_URI` → fall back to mock so the HUD always renders.

**Tech Stack:** Next.js 16 (App Router), TypeScript, `mongodb` Node driver, Vitest for unit tests.

**Spec:** `docs/superpowers/specs/2026-05-31-jarvis-real-metrics-design.md`

---

## Task 0: Probe Redash row schemas (research)

This task produces the column-name candidates for `kpiExtractors.ts`. Without it, later tasks will guess wrong column names.

**Files:**
- Create: `docs/superpowers/notes/2026-05-31-jarvis-redash-row-schemas.md`

- [ ] **Step 1: Connect to MongoDB and dump one row per slug**

Run (replace `<URI>` with the value from `.env.local`):

```bash
mongosh "<MONGO_URI>" --quiet --eval '
const slugs = [
  "engagement-dau-wau-mau",
  "retention-wow-app-open",
  "green-share-weekly",
  "top-metrics-inr",
  "engagement-streaks-gt6"
];
const db = db.getSiblingDB("speakx");
const coll = db.getCollection("investor_dashboard_cached_queries");
slugs.forEach(slug => {
  const doc = coll.findOne({ slug });
  print("\n=== " + slug + " ===");
  if (!doc) { print("MISSING"); return; }
  print("status: " + doc.status);
  print("fetched_at: " + doc.fetched_at);
  print("row count: " + (doc.rows ? doc.rows.length : 0));
  print("first row keys: " + (doc.rows && doc.rows[0] ? Object.keys(doc.rows[0]).join(", ") : "n/a"));
  print("first row: " + JSON.stringify(doc.rows && doc.rows[0], null, 2));
  print("last row: " + JSON.stringify(doc.rows && doc.rows[doc.rows.length-1], null, 2));
});
'
```

- [ ] **Step 2: Record findings**

Create `docs/superpowers/notes/2026-05-31-jarvis-redash-row-schemas.md` and paste, per slug:
- exact column names
- the column that holds the date/period (e.g. `date`, `month`, `week_start`)
- which column maps to each KPI (MAU/DAU/W1/conversion/revenue/streak)
- whether the latest row is the last array element or the row with the max date

- [ ] **Step 3: Commit notes**

```bash
git add docs/superpowers/notes/2026-05-31-jarvis-redash-row-schemas.md
git commit -m "docs(jarvis): record investor-dashboard Redash row schemas"
```

---

## Task 1: Add Vitest

This repo has no existing test runner. Add one before TDD on extractors.

**Files:**
- Modify: `package.json` (add devDeps + scripts)
- Create: `vitest.config.ts`

- [ ] **Step 1: Install vitest**

```bash
npm i -D vitest @types/node
```

- [ ] **Step 2: Create `vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    include: ["**/*.test.ts"],
    environment: "node",
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
});
```

- [ ] **Step 3: Add test scripts to `package.json`**

In `"scripts"` add:

```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 4: Sanity-check Vitest runs**

```bash
npm test
```

Expected: "No test files found" (exit 0). If exit non-zero, fix config.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json vitest.config.ts
git commit -m "build: add vitest"
```

---

## Task 2: TelemetryFrame types

**Files:**
- Create: `lib/jarvis/types.ts`

- [ ] **Step 1: Create the file**

```ts
// lib/jarvis/types.ts
// Real KPI shape served by /api/jarvis/metrics and consumed by useRealTelemetry.
// Mirrors the slot order rendered in components/jarvis/Cockpit.tsx.

export interface TelemetryFrame {
  t: number;             // ms epoch when the frame was assembled
  mau: number | null;
  dau: number | null;
  w1_retention: number | null;   // percent, 0..100
  conversion: number | null;     // percent, 0..100 (trial -> paid)
  revenue: number | null;        // INR, latest month
  streak: number | null;         // percent, 0..100 (% users with >6 lessons)
}

export interface MetricsResponse {
  frame: TelemetryFrame;
  fetched_at: string;            // ISO of latest cached doc fetched_at
  stale: boolean;
  source: "investor_dashboard" | "mock";
  errors?: string[];             // per-slug failures, empty when all good
}
```

- [ ] **Step 2: Commit**

```bash
git add lib/jarvis/types.ts
git commit -m "feat(jarvis): TelemetryFrame + MetricsResponse types"
```

---

## Task 3: `latestNumeric` helper — TDD

`latestNumeric(rows, candidates)` picks the latest row (by date column if present, else last array element) and returns the first non-null candidate field cast to `Number`, else `null`.

**Files:**
- Create: `lib/jarvis/kpiExtractors.ts`
- Test:   `lib/jarvis/kpiExtractors.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// lib/jarvis/kpiExtractors.test.ts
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
```

- [ ] **Step 2: Run test, expect FAIL**

```bash
npm test
```

Expected: `Cannot find module './kpiExtractors'` (or similar) — fail confirmed.

- [ ] **Step 3: Implement `latestNumeric`**

```ts
// lib/jarvis/kpiExtractors.ts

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
```

- [ ] **Step 4: Run test, expect PASS**

```bash
npm test
```

Expected: all 7 cases pass.

- [ ] **Step 5: Commit**

```bash
git add lib/jarvis/kpiExtractors.ts lib/jarvis/kpiExtractors.test.ts
git commit -m "feat(jarvis): latestNumeric row picker (TDD)"
```

---

## Task 4: Slug → KPI extractor map

Wires concrete extractors using column names locked in Task 0.

**Files:**
- Modify: `lib/jarvis/kpiExtractors.ts` (append `extractFrame`)
- Test:   `lib/jarvis/kpiExtractors.test.ts` (append)

> **Engineer note:** Replace each `candidate` array below with the **exact column names recorded in Task 0**. The arrays in this plan are placeholders.

- [ ] **Step 1: Write the failing test**

Append to `lib/jarvis/kpiExtractors.test.ts`:

```ts
import { extractFrame } from "./kpiExtractors";

describe("extractFrame", () => {
  it("returns a fully-populated frame from cached docs", () => {
    // Shape matches what /api/jarvis/metrics receives from Mongo.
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
      { slug: "engagement-dau-wau-mau", rows: [{ foo: 1 }] }, // no MAU/DAU columns
    ]);
    expect(frame.mau).toBeNull();
    expect(frame.dau).toBeNull();
    expect(frame.w1_retention).toBeNull();
  });
});
```

- [ ] **Step 2: Run, expect FAIL** (`extractFrame is not a function`)

```bash
npm test
```

- [ ] **Step 3: Append `extractors` + `extractFrame` to `lib/jarvis/kpiExtractors.ts`**

```ts
// lib/jarvis/kpiExtractors.ts (append below latestNumeric)

import type { TelemetryFrame } from "./types";

type Extractor = (rows: Row[]) => number | null;

// IMPORTANT: candidate arrays below must be replaced with exact column names
// recorded in docs/superpowers/notes/2026-05-31-jarvis-redash-row-schemas.md
// (Task 0). The placeholders cover common variants but are not authoritative.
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
      (frame as Record<string, number | null | number>)[field] = fn(doc.rows);
    }
  }
  return frame;
}
```

- [ ] **Step 4: Run, expect PASS**

```bash
npm test
```

- [ ] **Step 5: Commit**

```bash
git add lib/jarvis/kpiExtractors.ts lib/jarvis/kpiExtractors.test.ts
git commit -m "feat(jarvis): per-slug extractors + extractFrame (TDD)"
```

---

## Task 5: MongoClient singleton

Standard Next.js cached client pattern so HMR doesn't leak connections.

**Files:**
- Create: `lib/jarvis/mongoClient.ts`

- [ ] **Step 1: Install mongodb driver**

```bash
npm i mongodb
```

- [ ] **Step 2: Create the file**

```ts
// lib/jarvis/mongoClient.ts
import { MongoClient } from "mongodb";

// Cache the client on globalThis across Next.js hot reloads.
declare global {
  // eslint-disable-next-line no-var
  var __jarvis_mongo: { client: MongoClient | null; promise: Promise<MongoClient> | null } | undefined;
}

function cache() {
  if (!globalThis.__jarvis_mongo) {
    globalThis.__jarvis_mongo = { client: null, promise: null };
  }
  return globalThis.__jarvis_mongo;
}

export async function getMongoClient(): Promise<MongoClient> {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("mongo_not_configured");

  const c = cache();
  if (c.client) return c.client;
  if (c.promise) return c.promise;

  c.promise = MongoClient.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  }).then((client) => {
    c.client = client;
    c.promise = null;
    return client;
  });
  return c.promise;
}
```

- [ ] **Step 3: Commit**

```bash
git add lib/jarvis/mongoClient.ts package.json package-lock.json
git commit -m "feat(jarvis): MongoClient singleton"
```

---

## Task 6: `/api/jarvis/metrics` route — TDD with mock client

**Files:**
- Create: `app/api/jarvis/metrics/route.ts`
- Test:   `app/api/jarvis/metrics/route.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// app/api/jarvis/metrics/route.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { CachedDoc } from "@/lib/jarvis/kpiExtractors";

const fakeFind = vi.fn();
const fakeCollection = { find: fakeFind };
const fakeDb = { collection: vi.fn(() => fakeCollection) };
const fakeClient = { db: vi.fn(() => fakeDb) };

vi.mock("@/lib/jarvis/mongoClient", () => ({
  getMongoClient: vi.fn(async () => fakeClient),
}));

describe("GET /api/jarvis/metrics", () => {
  beforeEach(() => {
    process.env.MONGO_URI = "mongodb://stub";
    process.env.JARVIS_ORG_DB = "speakx";
    fakeFind.mockReset();
    fakeDb.collection.mockClear();
  });

  it("returns a populated frame", async () => {
    const docs: CachedDoc[] = [
      { slug: "engagement-dau-wau-mau", rows: [{ mau: 1000, dau: 250 }] },
      { slug: "top-metrics-inr",        rows: [{ revenue_inr: 4200000 }] },
    ];
    fakeFind.mockReturnValue({ toArray: async () => docs });

    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.frame.mau).toBe(1000);
    expect(body.frame.dau).toBe(250);
    expect(body.frame.revenue).toBe(4200000);
    expect(body.source).toBe("investor_dashboard");
  });

  it("returns 503 when MONGO_URI is missing", async () => {
    delete process.env.MONGO_URI;
    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(503);
  });
});
```

- [ ] **Step 2: Run, expect FAIL**

```bash
npm test
```

- [ ] **Step 3: Implement the route**

```ts
// app/api/jarvis/metrics/route.ts
import { NextResponse } from "next/server";
import { getMongoClient } from "@/lib/jarvis/mongoClient";
import { extractFrame, type CachedDoc } from "@/lib/jarvis/kpiExtractors";
import type { MetricsResponse } from "@/lib/jarvis/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NEEDED_SLUGS = [
  "engagement-dau-wau-mau",
  "retention-wow-app-open",
  "green-share-weekly",
  "top-metrics-inr",
  "engagement-streaks-gt6",
];

export async function GET(): Promise<NextResponse> {
  if (!process.env.MONGO_URI) {
    return NextResponse.json(
      { error: "mongo_not_configured" },
      { status: 503 },
    );
  }

  try {
    const client = await getMongoClient();
    const db = client.db(process.env.JARVIS_ORG_DB || "speakx");
    const coll = db.collection("investor_dashboard_cached_queries");
    const rawDocs = await coll
      .find({ slug: { $in: NEEDED_SLUGS } })
      .toArray();

    const docs: CachedDoc[] = rawDocs.map((d) => ({
      slug: String(d.slug),
      rows: Array.isArray(d.rows) ? (d.rows as Record<string, unknown>[]) : [],
    }));

    const frame = extractFrame(docs);
    const newestFetched = rawDocs
      .map((d) => (d.fetched_at instanceof Date ? d.fetched_at.toISOString() : String(d.fetched_at ?? "")))
      .filter(Boolean)
      .sort()
      .pop() || new Date().toISOString();

    const body: MetricsResponse = {
      frame,
      fetched_at: newestFetched,
      stale: false,
      source: "investor_dashboard",
      errors: NEEDED_SLUGS.filter((s) => !docs.find((d) => d.slug === s)).map(
        (s) => `slug_missing:${s}`,
      ),
    };
    return NextResponse.json(body);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
```

- [ ] **Step 4: Run, expect PASS**

```bash
npm test
```

- [ ] **Step 5: Commit**

```bash
git add app/api/jarvis/metrics/route.ts app/api/jarvis/metrics/route.test.ts
git commit -m "feat(jarvis): /api/jarvis/metrics route (TDD)"
```

---

## Task 7: `useRealTelemetry` hook

Polls `/api/jarvis/metrics`, exposes the same `{ current, history, tickHz }` shape that `useMockTelemetry` exposes today (so `app/jarvis/page.tsx` swap is a one-liner).

**Files:**
- Create: `hooks/useRealTelemetry.ts`

- [ ] **Step 1: Create the hook**

```ts
// hooks/useRealTelemetry.ts
"use client";
import { useEffect, useRef, useState } from "react";
import type { TelemetryFrame, MetricsResponse } from "@/lib/jarvis/types";

export interface RealTelemetrySeries {
  current: TelemetryFrame;
  history: TelemetryFrame[];
  tickHz: number;
  stale: boolean;
  source: "investor_dashboard" | "mock";
  error: string | null;
}

const EMPTY: TelemetryFrame = {
  t: 0, mau: null, dau: null, w1_retention: null,
  conversion: null, revenue: null, streak: null,
};

export function useRealTelemetry(historyLen = 60): RealTelemetrySeries {
  const intervalMs = Number(process.env.NEXT_PUBLIC_JARVIS_POLL_MS) || 15 * 60 * 1000;
  const [current, setCurrent] = useState<TelemetryFrame>(EMPTY);
  const [history, setHistory] = useState<TelemetryFrame[]>([]);
  const [stale, setStale] = useState(false);
  const [source, setSource] = useState<"investor_dashboard" | "mock">("investor_dashboard");
  const [error, setError] = useState<string | null>(null);
  const histRef = useRef<TelemetryFrame[]>([]);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch("/api/jarvis/metrics", { cache: "no-store" });
        if (!res.ok) {
          const text = await res.text();
          if (!cancelled) setError(`HTTP ${res.status}: ${text.slice(0, 120)}`);
          return;
        }
        const body = (await res.json()) as MetricsResponse;
        if (cancelled) return;
        const frame = { ...body.frame, t: Date.now() };
        setCurrent(frame);
        setStale(body.stale);
        setSource(body.source);
        setError(null);
        const next = [...histRef.current, frame].slice(-historyLen);
        histRef.current = next;
        setHistory(next);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    };
    poll();
    const id = setInterval(poll, intervalMs);
    return () => { cancelled = true; clearInterval(id); };
  }, [historyLen, intervalMs]);

  return { current, history, tickHz: 1000 / intervalMs, stale, source, error };
}

// Re-exported helpers compatible with the mock hook's API so call sites don't
// need a parallel implementation.
export function pctDelta(history: TelemetryFrame[], key: keyof Omit<TelemetryFrame, "t">): number {
  if (history.length < 2) return 0;
  const cur = history[history.length - 1][key];
  const prev = history[Math.max(0, history.length - 6)][key];
  if (cur === null || prev === null || !prev) return 0;
  return ((cur - prev) / prev) * 100;
}

export function seriesFor(history: TelemetryFrame[], key: keyof Omit<TelemetryFrame, "t">): number[] {
  return history.map((f) => (f[key] ?? 0));
}
```

- [ ] **Step 2: Commit**

```bash
git add hooks/useRealTelemetry.ts
git commit -m "feat(jarvis): useRealTelemetry polling hook"
```

---

## Task 8: Swap page + relabel cards

**Files:**
- Modify: `app/jarvis/page.tsx`
- Modify: `components/jarvis/Cockpit.tsx`

- [ ] **Step 1: Update `app/jarvis/page.tsx`**

Replace the existing `useMockTelemetry` import + usage. Full file:

```tsx
"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Cockpit } from "@/components/jarvis/Cockpit";
import { useRealTelemetry, pctDelta, seriesFor } from "@/hooks/useRealTelemetry";
import { useMockTelemetry, fmt as mockFmt, pctDelta as mockPctDelta, seriesFor as mockSeriesFor } from "@/hooks/useMockTelemetry";
import { useLiveKitRoom } from "@/hooks/useLiveKitRoom";
import type { LogEntry } from "@/components/jarvis/AgentLogTicker";

function useSoloFlag() {
  const [solo, setSolo] = useState(true);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setSolo(p.has("solo"));
  }, []);
  return solo;
}

const fmtUsd = (v: number | null) =>
  v === null ? "—" : `₹${Math.round(v).toLocaleString("en-IN")}`;
const fmtInt = (v: number | null) =>
  v === null ? "—" : Math.round(v).toLocaleString("en-IN");
const fmtPct = (v: number | null) =>
  v === null ? "—" : `${v.toFixed(1)}%`;

export default function JarvisPage() {
  const solo = useSoloFlag();
  const real = useRealTelemetry(60);
  const mock = useMockTelemetry(2000, 60);

  // Use mock data when ?solo=1, OR when real source explicitly fell back
  // (e.g. MONGO_URI missing on the server).
  const useMock = solo || real.error !== null;
  const current = useMock ? null : real.current;
  const history = useMock ? null : real.history;

  const { connected, agentPresent, audioLevel, publish, events } = useLiveKitRoom({
    room: "jarvis-hud",
    enabled: !solo,
  });

  const [log, setLog] = useState<LogEntry[]>([]);
  const lastPublishedT = useRef<number>(0);

  useEffect(() => {
    setLog([
      { t: Date.now(), text: "Boot sequence complete. Awaiting telemetry stream.", kind: "system" },
    ]);
  }, []);

  useEffect(() => {
    if (!real.error) return;
    setLog((prev) => [...prev, { t: Date.now(), text: `Real telemetry error: ${real.error}. Falling back to mock.`, kind: "alert" }]);
  }, [real.error]);

  useEffect(() => {
    if (!connected || solo || useMock || !current) return;
    if (current.t === lastPublishedT.current) return;
    lastPublishedT.current = current.t;
    publish({ type: "telemetry", ...current }).catch(() => {});
  }, [current, connected, publish, solo, useMock]);

  useEffect(() => {
    if (events.length === 0) return;
    setLog((prev) => {
      const known = new Set(prev.map((e) => e.t));
      const additions = events
        .filter((e) => e.type === "log")
        .map((e) => ({
          t: typeof e.t === "number" ? e.t : Date.now(),
          text: typeof e.text === "string" ? e.text : JSON.stringify(e),
          kind: (e.kind as LogEntry["kind"]) ?? "narration",
        }))
        .filter((e) => !known.has(e.t));
      return [...prev, ...additions].slice(-30);
    });
  }, [events]);

  const orbIntensity = useMemo(() => {
    if (audioLevel > 0.02) return Math.min(1, audioLevel * 1.6);
    return 0.05 + 0.05 * Math.sin(Date.now() / 1200);
  }, [audioLevel]);

  // Build metric props from whichever source is active.
  const metrics = useMock
    ? {
        revenue: { label: "MRR (mock)", value: mockFmt.usdFull(mock.current.revenue), unit: "/mo", delta: mockPctDelta(mock.history, "revenue"), history: mockSeriesFor(mock.history, "revenue") },
        signups: { label: "Signups (mock)", value: mockFmt.int(mock.current.signups), delta: mockPctDelta(mock.history, "signups"), history: mockSeriesFor(mock.history, "signups") },
        mau:     { label: "MAU (mock)", value: mockFmt.int(mock.current.mau), delta: mockPctDelta(mock.history, "mau"), history: mockSeriesFor(mock.history, "mau") },
        burn:    { label: "Burn (mock)", value: mockFmt.usdFull(mock.current.burn), unit: "/mo", delta: mockPctDelta(mock.history, "burn"), history: mockSeriesFor(mock.history, "burn"), align: "right" as const },
        runway:  { label: "Runway (mock)", value: mockFmt.mo(mock.current.runway), unit: "mo", delta: mockPctDelta(mock.history, "runway"), history: mockSeriesFor(mock.history, "runway"), align: "right" as const },
        nps:     { label: "NPS (mock)", value: mockFmt.nps(mock.current.nps), delta: mockPctDelta(mock.history, "nps"), history: mockSeriesFor(mock.history, "nps"), align: "right" as const },
      }
    : {
        revenue: { label: "MAU", value: fmtInt(current!.mau), delta: pctDelta(history!, "mau"), history: seriesFor(history!, "mau") },
        signups: { label: "DAU", value: fmtInt(current!.dau), delta: pctDelta(history!, "dau"), history: seriesFor(history!, "dau") },
        mau:     { label: "W1 RETENTION", value: fmtPct(current!.w1_retention), delta: pctDelta(history!, "w1_retention"), history: seriesFor(history!, "w1_retention") },
        burn:    { label: "TRIAL → PAID", value: fmtPct(current!.conversion), delta: pctDelta(history!, "conversion"), history: seriesFor(history!, "conversion"), align: "right" as const },
        runway:  { label: "REVENUE (INR)", value: fmtUsd(current!.revenue), unit: "/mo", delta: pctDelta(history!, "revenue"), history: seriesFor(history!, "revenue"), align: "right" as const },
        nps:     { label: "STREAK > 6 LESSONS", value: fmtPct(current!.streak), delta: pctDelta(history!, "streak"), history: seriesFor(history!, "streak"), align: "right" as const },
      };

  return (
    <Cockpit
      connected={solo ? true : connected}
      agentActive={solo ? true : agentPresent}
      tickRate={useMock ? 0.5 : real.tickHz}
      orbIntensity={orbIntensity}
      metrics={metrics}
      log={log}
    />
  );
}
```

- [ ] **Step 2: No edit needed in `Cockpit.tsx`**

Card labels are passed via props from `page.tsx`, so this swap alone changes the rendered labels.

- [ ] **Step 3: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors in files we touched. Pre-existing errors in `hooks/useGeminiLive.ts` can be ignored — they're unrelated.

- [ ] **Step 4: Commit**

```bash
git add app/jarvis/page.tsx
git commit -m "feat(jarvis): wire /jarvis to real SpeakX telemetry with mock fallback"
```

---

## Task 9: End-to-end manual verification

Tests above cover units. This task verifies the live system.

**Files:** none (verification only)

- [ ] **Step 1: Confirm `.env.local` has `MONGO_URI`**

```bash
grep -E "^MONGO_URI=" .env.local
```

Expected: non-empty value. If missing, paste it and rerun.

- [ ] **Step 2: Start dev server**

```bash
npm run dev
```

- [ ] **Step 3: Hit the API directly**

```bash
curl -s http://localhost:3000/api/jarvis/metrics | jq
```

Expected: JSON with `frame.mau`, `frame.dau`, etc. — at least one field non-null. If all null, revisit Task 0 column names.

- [ ] **Step 4: Open the HUD**

Open `http://localhost:3000/jarvis` in a browser. Cards should show real numbers (e.g. real MAU instead of mock $48,000 MRR). Labels: MAU, DAU, W1 RETENTION, TRIAL → PAID, REVENUE (INR), STREAK > 6 LESSONS.

- [ ] **Step 5: Open with mock fallback**

Open `http://localhost:3000/jarvis?solo=1`. Cards should show mock labels with "(mock)" suffix and synthetic values.

- [ ] **Step 6: Run agent + verify narration**

```bash
server/agent/.venv/bin/python -m server.agent.agent dev
```

Open `http://localhost:3000/jarvis` (without `?solo=1`). Wait up to 15 min for a delta to cross threshold (or restart agent + reload HUD to force a fresh frame). Agent feed in HUD should print a "narrating" log; Cartesia audio should play via room audio track.

- [ ] **Step 7: Final commit (no code changes)**

If any cleanup was needed during verification (e.g. extractor column tweaks), commit them. Otherwise:

```bash
git log --oneline | head -10
```

Plan complete when all 9 tasks done.
