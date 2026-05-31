# Jarvis HUD — Real Metrics Source (SpeakX Investor Dashboard)

Date: 2026-05-31
Status: Approved
Project: `zivon-core` (this repo)
Upstream reference: `/Users/prateekbhardwaj/Developer/backend/zivon` (zivon-finance + investor-dashboard handlers)

## Problem

`/jarvis` currently shows synthetic metrics (`useMockTelemetry`). Switch to real SpeakX business KPIs sourced from the Investor Dashboard's Mongo-cached Redash queries.

## Locked decisions

| Item | Value |
|------|-------|
| Source | SpeakX Investor Dashboard (Redash-cached results) |
| Org | `speakx` |
| Access path | Direct MongoDB from Next.js server route (mirrors `zivon-finance`'s internal pattern — Go service → own Mongo cluster) |
| Mongo collection | `investor_dashboard_cached_queries` in DB `speakx` |
| Freshness | Live poll, 15 min interval (matches cached refresh cadence) |
| HUD slot count | 6 |
| KPIs | MAU, DAU, W1 retention, Trial → Paid conversion, MRR (INR), Avg Streak / Gt6 |
| Fallback | If `MONGO_URI` missing → revert to mock data so HUD still renders |

## Architecture

```
HUD (browser)
   │  poll GET /api/jarvis/metrics every 15 min
   ▼
Next.js server route (/api/jarvis/metrics)
   ├─ singleton MongoClient(MONGO_URI)
   ├─ db("speakx").collection("investor_dashboard_cached_queries")
   ├─ find({ slug: { $in: [<6 needed slugs>] } })
   ├─ kpiExtractors[slug] → numeric KPI per metric
   └─ returns { kpis, fetched_at, source: "investor_dashboard", stale? }

LiveKit room (existing)
   ▲ HUD publishes the same frame as a data-channel telemetry message
Agent worker (Python, existing)
   └─ delta detector + narration (no agent-side changes)
```

## File layout

```
app/api/jarvis/metrics/route.ts          # NEW — Mongo read, KPI extract, GET handler
lib/jarvis/
  mongoClient.ts                         # NEW — MongoClient singleton cached on globalThis
  kpiExtractors.ts                       # NEW — per-slug row → number
  types.ts                               # NEW — TelemetryFrame shape (real KPIs)
hooks/useRealTelemetry.ts                # NEW — polls /api/jarvis/metrics, exposes same series API as useMockTelemetry
app/jarvis/page.tsx                      # EDIT — swap useMockTelemetry → useRealTelemetry, update card labels
hooks/useMockTelemetry.ts                # KEEP — fallback when env missing or ?solo=1
components/jarvis/Cockpit.tsx            # EDIT — relabel cards (MAU, DAU, W1, etc.)
docs/superpowers/specs/2026-05-31-jarvis-real-metrics-design.md  # this file
```

## Data flow

1. `/jarvis` mounts. `useRealTelemetry`:
   - immediate `GET /api/jarvis/metrics`
   - schedules `setInterval(poll, JARVIS_POLL_MS || 900_000)`
   - keeps a rolling history of last 60 frames in `useState`
2. Route handler (`app/api/jarvis/metrics/route.ts`):
   - opens (or reuses) `MongoClient(process.env.MONGO_URI)` via singleton
   - selects `db = client.db(process.env.JARVIS_ORG_DB || "speakx")`
   - `coll = db.collection("investor_dashboard_cached_queries")`
   - reads docs whose `slug` matches the 5 needed slugs (one query serves multiple KPIs — `engagement-dau-wau-mau` provides both MAU and DAU — so 5 cached docs cover 6 KPIs)
   - runs slug → extractor → numeric value
   - composes `TelemetryFrame { t, mau, dau, w1_retention, conversion, revenue, streak }`
3. Hook surfaces `current`, `history`, `tickHz` matching the existing `useMockTelemetry` interface — call sites need only a one-line swap.
4. When connected to LiveKit (non-`solo`) the HUD publishes each new frame on the room data channel. Agent's existing delta detector and narration pipeline are unchanged.

## KPI extractors

Each Redash query returns `rows: Array<Record<string, any>>`. Column names are not statically known from the Go code — they originate in Redash SQL. Column probing is an **implementation-time** step: open one cached doc per slug, list keys, lock the extractor.

Skeleton (column candidates are placeholders to be confirmed):

```ts
type Extractor = (rows: Array<Record<string, any>>) => number | null;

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

// latestNumeric: picks the row with the newest date-like column (or the last
// element when no date column is present), then returns the first non-null
// candidate field cast to Number. Returns null if nothing matches.
```

`latestNumeric` is conservative: missing column → `null` → HUD card renders `—` and `pctDelta` is skipped. No throws.

## Error handling

| Condition | Behavior |
|-----------|----------|
| `MONGO_URI` not set | route returns `503 {error:"mongo_not_configured"}`; hook logs one alert entry, falls back to mock telemetry so HUD still functions |
| Mongo connect/query timeout (>5 s) | last successful frame returned with `stale: true`; status rail shows "TELEMETRY STALE" amber pill |
| Slug missing from collection | corresponding KPI = `null`; card shows `—` |
| Extractor returns `null` | same as above; no delta narration for that metric |
| Document parse error | logged server-side; KPI = `null`; rest of frame still returned |

## Env

Add to `.env.local`:

```
MONGO_URI=mongodb+srv://...                  # server-side; required for real data; absent → mock fallback
JARVIS_ORG_DB=speakx                         # server-side; optional override; defaults to "speakx"
NEXT_PUBLIC_JARVIS_POLL_MS=900000            # client-side (Next.js requires NEXT_PUBLIC_ prefix); optional; defaults to 15 min
```

## Non-goals

- No write path. Read-only.
- No JWT/auth. `MONGO_URI` is the only credential.
- No historical backfill from Mongo. Sparklines are built from frames observed in the current session.
- No agent prompt changes. Existing delta-detection narration pipeline carries over verbatim.

## Open risks

- **Column-name drift** — Redash row column names are unknown until probed. Mitigation: 30-minute probe step before extractor implementation; multiple candidate names per field.
- **MRR vs latest-month revenue** — `top-metrics-inr` likely returns monthly totals, not MRR. May need a different query or a derived calculation. Lock during probe.
- **Wrong cluster / missing `speakx` DB** at user's `MONGO_URI` → `503` surfaces clearly in HUD log.
- **Mongo network latency** from local dev → if poll > 5 s, stale flag triggers (handled).

## Implementation order

1. Probe one cached doc per slug; record exact column names; lock extractors.
2. Build `lib/jarvis/mongoClient.ts` + `lib/jarvis/types.ts`.
3. Build `app/api/jarvis/metrics/route.ts` with stub extractors; verify route returns real numbers.
4. Build `hooks/useRealTelemetry.ts` matching `useMockTelemetry` interface.
5. Swap in `app/jarvis/page.tsx`; relabel cards in `Cockpit.tsx`.
6. End-to-end: HUD renders real KPIs → publishes to LiveKit → agent narrates a real delta.
