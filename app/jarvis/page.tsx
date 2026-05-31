"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Cockpit } from "@/components/jarvis/Cockpit";
import { useRealTelemetry, pctDelta, seriesFor } from "@/hooks/useRealTelemetry";
import {
  useMockTelemetry,
  fmt as mockFmt,
  pctDelta as mockPctDelta,
  seriesFor as mockSeriesFor,
} from "@/hooks/useMockTelemetry";
import { useLiveKitRoom } from "@/hooks/useLiveKitRoom";
import type { LogEntry } from "@/components/jarvis/AgentLogTicker";

// The 6 cockpit slot keys are positional (legacy from the mock layout). Each
// is bound to a real TelemetryFrame field via this map. Agent publishes
// kpi_focus events using the real-frame key — we translate back to a slot key
// when revealing.
type SlotKey = "revenue" | "signups" | "mau" | "burn" | "runway" | "nps";
type FrameKey =
  | "mau"
  | "dau_mau"
  | "wau_mau"
  | "w1_retention"
  | "paid_users"
  | "time_spent_per_dau";

const SLOT_TO_FRAME: Record<SlotKey, FrameKey> = {
  revenue: "mau",
  signups: "dau_mau",
  mau: "wau_mau",
  burn: "w1_retention",
  runway: "paid_users",
  nps: "time_spent_per_dau",
};
const FRAME_TO_SLOT: Record<FrameKey, SlotKey> = Object.fromEntries(
  Object.entries(SLOT_TO_FRAME).map(([s, f]) => [f, s]),
) as Record<FrameKey, SlotKey>;

const SOLO_ROTATION_MS = 4000; // simulated reveal cadence in mock mode

function useSoloFlag() {
  const [solo, setSolo] = useState(true);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setSolo(p.has("solo"));
  }, []);
  return solo;
}

const fmtInt = (v: number | null) =>
  v === null ? "—" : Math.round(v).toLocaleString("en-IN");
const fmtPct = (v: number | null) =>
  v === null ? "—" : `${v.toFixed(1)}%`;
const fmtMin = (v: number | null) =>
  v === null ? "—" : v.toFixed(1);

export default function JarvisPage() {
  const solo = useSoloFlag();
  const real = useRealTelemetry(60);
  const mock = useMockTelemetry(2000, 60);

  const useMock = solo || real.error !== null;
  const current = useMock ? null : real.current;
  const history = useMock ? null : real.history;

  const { connected, agentPresent, agentState, audioLevel, publish, events } = useLiveKitRoom({
    room: "jarvis-hud",
    enabled: !solo,
  });

  // Solo/mock: cycle through the 4 states so the demo shows visual diff.
  const [soloState, setSoloState] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [forcedState, setForcedState] = useState<
    "idle" | "listening" | "thinking" | "speaking" | null
  >(null);
  useEffect(() => {
    if (!solo) return;
    const order = ["listening", "thinking", "speaking", "idle"] as const;
    let i = 0;
    setSoloState(order[0]);
    const id = setInterval(() => {
      i = (i + 1) % order.length;
      setSoloState(order[i]);
    }, 2500);
    return () => clearInterval(id);
  }, [solo]);

  const [log, setLog] = useState<LogEntry[]>([]);
  const [revealedSlots, setRevealedSlots] = useState<Set<SlotKey>>(new Set());
  // pulseKeys retrigger a flash on already-revealed cards when re-narrated
  const [pulseKeys, setPulseKeys] = useState<Record<SlotKey, number>>({
    revenue: 0, signups: 0, mau: 0, burn: 0, runway: 0, nps: 0,
  });
  const lastPublishedT = useRef<number>(0);
  const lastFocusEventT = useRef<number>(0);

  // Boot log
  useEffect(() => {
    setLog([
      { t: Date.now(), text: "Boot sequence complete. Awaiting Jarvis to call out metrics.", kind: "system" },
    ]);
  }, []);

  // Surface real-source errors
  useEffect(() => {
    if (!real.error) return;
    setLog((prev) => [
      ...prev,
      { t: Date.now(), text: `Real telemetry error: ${real.error}. Mock fallback active.`, kind: "alert" },
    ]);
  }, [real.error]);

  // Publish telemetry to room (only when using real data)
  useEffect(() => {
    if (!connected || solo || useMock || !current) return;
    if (current.t === lastPublishedT.current) return;
    lastPublishedT.current = current.t;
    publish({ type: "telemetry", ...current }).catch(() => {});
  }, [current, connected, publish, solo, useMock]);

  // Consume agent events: log + kpi_focus reveal
  useEffect(() => {
    if (events.length === 0) return;
    const fresh = events.filter((e) => {
      const t = typeof e.t === "number" ? e.t : 0;
      return t > lastFocusEventT.current;
    });
    if (fresh.length === 0) return;
    let maxT = lastFocusEventT.current;

    setLog((prev) => {
      const known = new Set(prev.map((e) => e.t));
      const additions = fresh
        .filter((e) => e.type === "log")
        .map((e) => ({
          t: typeof e.t === "number" ? e.t : Date.now(),
          text: typeof e.text === "string" ? e.text : JSON.stringify(e),
          kind: (e.kind as LogEntry["kind"]) ?? "narration",
        }))
        .filter((e) => !known.has(e.t));
      return [...prev, ...additions].slice(-30);
    });

    for (const e of fresh) {
      const t = typeof e.t === "number" ? e.t : 0;
      if (t > maxT) maxT = t;
      if (e.type !== "kpi_focus") continue;
      const frameKey = e.slot as FrameKey;
      const slot = FRAME_TO_SLOT[frameKey];
      if (!slot) continue;
      setRevealedSlots((prev) => {
        const next = new Set(prev);
        next.add(slot);
        return next;
      });
      setPulseKeys((prev) => ({ ...prev, [slot]: (prev[slot] || 0) + 1 }));
    }
    lastFocusEventT.current = maxT;
  }, [events]);

  // Solo / mock mode: rotate reveals on a fixed cadence so the demo "speaks"
  // even without an agent connected.
  useEffect(() => {
    if (!useMock) return;
    const order: SlotKey[] = ["revenue", "signups", "mau", "burn", "runway", "nps"];
    let i = 0;
    const reveal = (slot: SlotKey) => {
      setRevealedSlots((prev) => new Set(prev).add(slot));
      setPulseKeys((prev) => ({ ...prev, [slot]: (prev[slot] || 0) + 1 }));
      setLog((prev) =>
        [
          ...prev,
          { t: Date.now(), text: `Jarvis calls out ${slot.toUpperCase()}.`, kind: "narration" as const },
        ].slice(-30),
      );
    };
    reveal(order[0]);
    i = 1;
    const id = setInterval(() => {
      reveal(order[i % order.length]);
      i++;
    }, SOLO_ROTATION_MS);
    return () => clearInterval(id);
  }, [useMock]);

  const orbIntensity = useMemo(() => {
    if (audioLevel > 0.02) return Math.min(1, audioLevel * 1.6);
    return 0.05 + 0.05 * Math.sin(Date.now() / 1200);
  }, [audioLevel]);

  const baseCards: Record<SlotKey, ReturnType<typeof buildMockCard> | ReturnType<typeof buildRealCard>> = useMock
    ? {
        revenue: buildMockCard("MRR (mock)", mockFmt.usdFull(mock.current.revenue), mockPctDelta(mock.history, "revenue"), mockSeriesFor(mock.history, "revenue"), "/mo"),
        signups: buildMockCard("Signups (mock)", mockFmt.int(mock.current.signups), mockPctDelta(mock.history, "signups"), mockSeriesFor(mock.history, "signups")),
        mau:     buildMockCard("MAU (mock)", mockFmt.int(mock.current.mau), mockPctDelta(mock.history, "mau"), mockSeriesFor(mock.history, "mau")),
        burn:    buildMockCard("Burn (mock)", mockFmt.usdFull(mock.current.burn), mockPctDelta(mock.history, "burn"), mockSeriesFor(mock.history, "burn"), "/mo", "right"),
        runway:  buildMockCard("Runway (mock)", mockFmt.mo(mock.current.runway), mockPctDelta(mock.history, "runway"), mockSeriesFor(mock.history, "runway"), "mo", "right"),
        nps:     buildMockCard("NPS (mock)", mockFmt.nps(mock.current.nps), mockPctDelta(mock.history, "nps"), mockSeriesFor(mock.history, "nps"), undefined, "right"),
      }
    : {
        revenue: buildRealCard("MAU", fmtInt(current!.mau), pctDelta(history!, "mau"), seriesFor(history!, "mau")),
        signups: buildRealCard("DAU / MAU", fmtPct(current!.dau_mau), pctDelta(history!, "dau_mau"), seriesFor(history!, "dau_mau")),
        mau:     buildRealCard("WAU / MAU", fmtPct(current!.wau_mau), pctDelta(history!, "wau_mau"), seriesFor(history!, "wau_mau")),
        burn:    buildRealCard("W1 RETENTION", fmtPct(current!.w1_retention), pctDelta(history!, "w1_retention"), seriesFor(history!, "w1_retention"), undefined, "right"),
        runway:  buildRealCard("PAID USERS", fmtInt(current!.paid_users), pctDelta(history!, "paid_users"), seriesFor(history!, "paid_users"), undefined, "right"),
        nps:     buildRealCard("TIME / DAU", fmtMin(current!.time_spent_per_dau), pctDelta(history!, "time_spent_per_dau"), seriesFor(history!, "time_spent_per_dau"), "min", "right"),
      };

  const metrics = {
    revenue: { ...baseCards.revenue, revealed: revealedSlots.has("revenue"), pulseKey: pulseKeys.revenue },
    signups: { ...baseCards.signups, revealed: revealedSlots.has("signups"), pulseKey: pulseKeys.signups },
    mau:     { ...baseCards.mau,     revealed: revealedSlots.has("mau"),     pulseKey: pulseKeys.mau },
    burn:    { ...baseCards.burn,    revealed: revealedSlots.has("burn"),    pulseKey: pulseKeys.burn },
    runway:  { ...baseCards.runway,  revealed: revealedSlots.has("runway"),  pulseKey: pulseKeys.runway },
    nps:     { ...baseCards.nps,     revealed: revealedSlots.has("nps"),     pulseKey: pulseKeys.nps },
  };

  return (
    <Cockpit
      connected={solo ? true : connected}
      agentActive={solo ? true : agentPresent}
      agentState={forcedState ?? (solo ? soloState : agentState)}
      onForceState={(s) => setForcedState(s)}
      tickRate={useMock ? 0.5 : real.tickHz}
      orbIntensity={orbIntensity}
      metrics={metrics}
      log={log}
    />
  );
}

function buildMockCard(
  label: string,
  value: string,
  delta: number,
  history: number[],
  unit?: string,
  align?: "left" | "right",
) {
  return { label, value, delta, history, unit, align };
}

function buildRealCard(
  label: string,
  value: string,
  delta: number,
  history: number[],
  unit?: string,
  align?: "left" | "right",
) {
  return { label, value, delta, history, unit, align };
}
