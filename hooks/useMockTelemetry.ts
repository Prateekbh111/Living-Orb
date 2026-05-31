"use client";
import { useEffect, useRef, useState } from "react";

export interface TelemetryFrame {
  t: number;
  revenue: number;     // $/mo
  signups: number;     // 24h count
  mau: number;
  burn: number;        // $/mo
  cash: number;        // $ on hand
  runway: number;      // months (derived)
  nps: number;
}

export interface TelemetrySeries {
  current: TelemetryFrame;
  history: TelemetryFrame[];
  tickHz: number;
}

const SEED: TelemetryFrame = {
  t: 0,
  revenue: 48000,
  signups: 120,
  mau: 8400,
  burn: 32000,
  cash: 460000,
  runway: 14.4,
  nps: 60,
};

function walk(v: number, pct: number, min?: number, max?: number) {
  const delta = v * (Math.random() - 0.5) * 2 * pct;
  let n = v + delta;
  if (min !== undefined) n = Math.max(min, n);
  if (max !== undefined) n = Math.min(max, n);
  return n;
}

export function useMockTelemetry(intervalMs = 2000, historyLen = 60): TelemetrySeries {
  const [frame, setFrame] = useState<TelemetryFrame>(() => ({ ...SEED, t: 0 }));
  const historyRef = useRef<TelemetryFrame[]>([]);
  const [history, setHistory] = useState<TelemetryFrame[]>([]);

  useEffect(() => {
    let mounted = true;
    let last: TelemetryFrame = { ...SEED, t: Date.now() };
    historyRef.current = [last];
    setFrame(last);
    setHistory([last]);

    const tick = () => {
      if (!mounted) return;
      const revenue = walk(last.revenue, 0.012, 1000);
      const signups = Math.round(walk(last.signups, 0.08, 0));
      const mau = walk(last.mau, 0.006, 100);
      const burn = walk(last.burn, 0.008, 1000);
      const cash = Math.max(0, last.cash - burn / 30 / (1000 * 60 * 60 * 24 / intervalMs));
      const runway = burn > 0 ? cash / burn : 0;
      const nps = Math.max(0, Math.min(100, walk(last.nps, 0.015)));
      const next: TelemetryFrame = {
        t: Date.now(),
        revenue,
        signups,
        mau,
        burn,
        cash,
        runway,
        nps,
      };
      last = next;
      const hist = [...historyRef.current, next].slice(-historyLen);
      historyRef.current = hist;
      setFrame(next);
      setHistory(hist);
    };

    const id = setInterval(tick, intervalMs);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, [intervalMs, historyLen]);

  return { current: frame, history, tickHz: 1000 / intervalMs };
}

// formatters — INR (lakh / crore grouping)
export const fmt = {
  usd: (v: number) =>
    v >= 1000 ? `₹${(v / 1000).toFixed(1)}k` : `₹${v.toFixed(0)}`,
  usdFull: (v: number) =>
    `₹${Math.round(v).toLocaleString("en-IN")}`,
  int: (v: number) => Math.round(v).toLocaleString("en-IN"),
  mo: (v: number) => v.toFixed(1),
  nps: (v: number) => Math.round(v).toString(),
};

export function pctDelta(history: TelemetryFrame[], key: keyof Omit<TelemetryFrame, "t">) {
  if (history.length < 2) return 0;
  const cur = history[history.length - 1][key] as number;
  const prev = history[Math.max(0, history.length - 6)][key] as number;
  if (!prev) return 0;
  return ((cur - prev) / prev) * 100;
}

export function seriesFor(history: TelemetryFrame[], key: keyof Omit<TelemetryFrame, "t">) {
  return history.map((f) => f[key] as number);
}
