"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Cockpit } from "@/components/jarvis/Cockpit";
import { fmt, pctDelta, seriesFor, useMockTelemetry } from "@/hooks/useMockTelemetry";
import { useLiveKitRoom } from "@/hooks/useLiveKitRoom";
import type { LogEntry } from "@/components/jarvis/AgentLogTicker";

// Disable LiveKit by appending ?solo=1 — useful when running HUD without
// agent or env credentials.
function useSoloFlag() {
  const [solo, setSolo] = useState(true);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setSolo(p.has("solo"));
  }, []);
  return solo;
}

export default function JarvisPage() {
  const { current, history, tickHz } = useMockTelemetry(2000, 60);
  const solo = useSoloFlag();
  const { connected, agentPresent, audioLevel, publish, events, error } = useLiveKitRoom({
    room: "jarvis-hud",
    enabled: !solo,
  });

  const [log, setLog] = useState<LogEntry[]>([]);
  const lastNarrationRef = useRef<number>(0);
  const lastPublishedT = useRef<number>(0);

  // Boot log (client-only)
  useEffect(() => {
    setLog([
      { t: Date.now(), text: "Boot sequence complete. Awaiting telemetry stream.", kind: "system" },
    ]);
  }, []);

  // Surface connection errors to the log
  useEffect(() => {
    if (!error) return;
    setLog((prev) => [...prev, { t: Date.now(), text: `Link error: ${error}`, kind: "alert" }]);
  }, [error]);

  useEffect(() => {
    if (solo) return;
    setLog((prev) => [
      ...prev,
      { t: Date.now(), text: connected ? "LiveKit link established." : "LiveKit link down.", kind: "system" },
    ]);
  }, [connected, solo]);

  // Publish telemetry to room data channel
  useEffect(() => {
    if (!connected || solo) return;
    if (current.t === lastPublishedT.current) return;
    lastPublishedT.current = current.t;
    publish({ type: "telemetry", ...current }).catch(() => {});
  }, [current, connected, publish, solo]);

  // Merge agent events into log
  useEffect(() => {
    if (events.length === 0) return;
    setLog((prev) => {
      const knownTs = new Set(prev.map((e) => e.t));
      const additions = events
        .filter((e) => e.type === "log")
        .map((e) => ({
          t: typeof e.t === "number" ? e.t : Date.now(),
          text: typeof e.text === "string" ? e.text : JSON.stringify(e),
          kind: (e.kind as LogEntry["kind"]) ?? "narration",
        }))
        .filter((e) => !knownTs.has(e.t));
      return [...prev, ...additions].slice(-30);
    });
  }, [events]);

  // Local narration fallback when agent is absent (solo mode or agent offline)
  useEffect(() => {
    if (agentPresent && !solo) return;
    if (history.length < 6) return;
    const now = Date.now();
    if (now - lastNarrationRef.current < 15000) return;

    type Key = "revenue" | "signups" | "mau" | "burn" | "runway" | "nps";
    const keys: Key[] = ["revenue", "signups", "mau", "burn", "runway", "nps"];
    const labels: Record<Key, string> = {
      revenue: "MRR",
      signups: "Signup velocity",
      mau: "MAU",
      burn: "Burn",
      runway: "Runway",
      nps: "NPS",
    };
    let strongest: { k: Key; d: number } | null = null;
    for (const k of keys) {
      const d = pctDelta(history, k);
      if (!strongest || Math.abs(d) > Math.abs(strongest.d)) strongest = { k, d };
    }
    if (!strongest || Math.abs(strongest.d) < 1.5) return;
    const dir = strongest.d >= 0 ? "up" : "down";
    const sign = strongest.d >= 0 ? "+" : "";
    const text = `${labels[strongest.k]} trending ${dir} ${sign}${strongest.d.toFixed(1)}% over last interval.`;
    lastNarrationRef.current = now;
    const entry: LogEntry = { t: now, text, kind: "narration" };
    setLog((prev) => [...prev, entry].slice(-30));
  }, [history, agentPresent, solo]);

  const orbIntensity = useMemo(() => {
    if (audioLevel > 0.02) return Math.min(1, audioLevel * 1.6);
    // gentle ambient breath
    return 0.05 + 0.05 * Math.sin(Date.now() / 1200);
  }, [audioLevel]);

  return (
    <Cockpit
      connected={solo ? true : connected}
      agentActive={solo ? true : agentPresent}
      tickRate={tickHz}
      orbIntensity={orbIntensity}
      metrics={{
        revenue: {
          label: "MRR",
          value: fmt.usdFull(current.revenue),
          unit: "/mo",
          delta: pctDelta(history, "revenue"),
          history: seriesFor(history, "revenue"),
        },
        signups: {
          label: "Signups (24h)",
          value: fmt.int(current.signups),
          delta: pctDelta(history, "signups"),
          history: seriesFor(history, "signups"),
        },
        mau: {
          label: "MAU",
          value: fmt.int(current.mau),
          delta: pctDelta(history, "mau"),
          history: seriesFor(history, "mau"),
        },
        burn: {
          label: "Burn",
          value: fmt.usdFull(current.burn),
          unit: "/mo",
          delta: pctDelta(history, "burn"),
          history: seriesFor(history, "burn"),
        },
        runway: {
          label: "Runway",
          value: fmt.mo(current.runway),
          unit: "mo",
          delta: pctDelta(history, "runway"),
          history: seriesFor(history, "runway"),
        },
        nps: {
          label: "NPS",
          value: fmt.nps(current.nps),
          delta: pctDelta(history, "nps"),
          history: seriesFor(history, "nps"),
        },
      }}
      log={log}
    />
  );
}
