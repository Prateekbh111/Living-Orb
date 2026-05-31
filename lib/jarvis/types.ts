// lib/jarvis/types.ts
// Real KPI shape served by /api/jarvis/metrics and consumed by useRealTelemetry.
// Field semantics locked against actual SpeakX Investor Dashboard cached docs
// in db("speakx-zivon").collection("investor_dashboard_cached_queries").

export interface TelemetryFrame {
  t: number;                       // ms epoch when the frame was assembled
  mau: number | null;              // "App Open MAU" — q1809 latest month
  dau_mau: number | null;          // "DAU/MAU" % — q1809
  wau_mau: number | null;          // "WAU/MAU" % — q1809
  w1_retention: number | null;     // "w1_users" % — q1800 latest week
  paid_users: number | null;       // "Paid Users" — q1809
  time_spent_per_dau: number | null; // "Time Spent/DAU" minutes — q1809
}

export interface MetricsResponse {
  frame: TelemetryFrame;
  fetched_at: string;              // ISO of latest cached doc fetched_at
  stale: boolean;
  source: "investor_dashboard" | "mock";
  errors?: string[];               // per-query failures, empty when all good
}
