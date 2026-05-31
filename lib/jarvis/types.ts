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
