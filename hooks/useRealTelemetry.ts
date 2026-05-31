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
  t: 0,
  mau: null,
  dau_mau: null,
  wau_mau: null,
  w1_retention: null,
  paid_users: null,
  time_spent_per_dau: null,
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
