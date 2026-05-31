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

const fmtInr = (v: number | null) =>
  v === null ? "—" : `₹${Math.round(v).toLocaleString("en-IN")}`;
const fmtInt = (v: number | null) =>
  v === null ? "—" : Math.round(v).toLocaleString("en-IN");
const fmtPct = (v: number | null) =>
  v === null ? "—" : `${v.toFixed(1)}%`;

export default function JarvisPage() {
  const solo = useSoloFlag();
  const real = useRealTelemetry(60);
  const mock = useMockTelemetry(2000, 60);

  // Use mock data when ?solo=1, OR when real source explicitly errored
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
    setLog((prev) => [
      ...prev,
      { t: Date.now(), text: `Real telemetry error: ${real.error}. Falling back to mock.`, kind: "alert" },
    ]);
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
        runway:  { label: "REVENUE (INR)", value: fmtInr(current!.revenue), unit: "/mo", delta: pctDelta(history!, "revenue"), history: seriesFor(history!, "revenue"), align: "right" as const },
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
