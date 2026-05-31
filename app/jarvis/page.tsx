"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Cockpit } from "@/components/jarvis/Cockpit";
import { useRealTelemetry, pctDelta, seriesFor } from "@/hooks/useRealTelemetry";
import {
  useMockTelemetry,
  fmt as mockFmt,
  pctDelta as mockPctDelta,
  seriesFor as mockSeriesFor,
} from "@/hooks/useMockTelemetry";
import { useGeminiLive } from "@/hooks/useGeminiLive";
import type { LogEntry } from "@/components/jarvis/AgentLogTicker";
import type { CoreState } from "@/lib/stateMachine";
import type { AgentState } from "@/hooks/useLiveKitRoom";

type SlotKey = "revenue" | "signups" | "mau" | "burn" | "runway" | "nps";

const SOLO_ROTATION_MS = 4000;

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

// CoreState → AgentState. Treat "neutral" as "idle" for the HUD pill.
function toAgentState(s: CoreState, enabled: boolean): AgentState {
  if (!enabled) return "idle";
  if (s === "neutral") return "idle";
  return s;
}

export default function JarvisPage() {
  const solo = useSoloFlag();
  const real = useRealTelemetry(60);
  const mock = useMockTelemetry(2000, 60);

  const useMock = solo || real.error !== null;
  const current = useMock ? null : real.current;
  const history = useMock ? null : real.history;

  // Voice: Gemini Live (same as /).
  const [serverVad] = useState(true);

  // Refs let tool callbacks see the latest telemetry without rebuilding the session.
  const currentRef = useRef(current);
  const useMockRef = useRef(useMock);
  const mockRef = useRef(mock.current);
  useEffect(() => { currentRef.current = current; }, [current]);
  useEffect(() => { useMockRef.current = useMock; }, [useMock]);
  useEffect(() => { mockRef.current = mock.current; }, [mock.current]);

  type MetricKey =
    | "mau"
    | "dau_mau"
    | "wau_mau"
    | "w1_retention"
    | "paid_users"
    | "time_spent_per_dau";

  // Map metric (frame) key → cockpit slot key for visual highlighting.
  const METRIC_TO_SLOT: Record<MetricKey, SlotKey> = {
    mau: "revenue",
    dau_mau: "signups",
    wau_mau: "mau",
    w1_retention: "burn",
    paid_users: "runway",
    time_spent_per_dau: "nps",
  };

  const readMetric = useCallback((name: MetricKey) => {
    if (useMockRef.current) {
      const m = mockRef.current;
      const fallback = {
        mau: m.mau,
        dau_mau: 0,
        wau_mau: 0,
        w1_retention: 0,
        paid_users: 0,
        time_spent_per_dau: 0,
      }[name];
      return { name, value: fallback, unit: "(mock)" };
    }
    const c = currentRef.current;
    if (!c) return { name, value: null, error: "telemetry not yet available" };
    return { name, value: c[name], unit: name.endsWith("_mau") || name === "w1_retention" ? "percent" : "" };
  }, []);

  const toolDeclarations = useMemo(() => [
    {
      name: "get_metric",
      description: "Read the current value of an app KPI. Use when the user asks about a specific metric.",
      parameters: {
        type: "object",
        properties: {
          name: {
            type: "string",
            enum: ["mau", "dau_mau", "wau_mau", "w1_retention", "paid_users", "time_spent_per_dau"],
            description: "Metric key. mau=Monthly Active Users, dau_mau=DAU/MAU ratio, wau_mau=WAU/MAU ratio, w1_retention=week-1 retention %, paid_users=paying users count, time_spent_per_dau=avg minutes per DAU.",
          },
        },
        required: ["name"],
      },
    },
    {
      name: "list_metrics",
      description: "Return the full snapshot of all KPI metrics.",
      parameters: { type: "object", properties: {} },
    },
    {
      name: "focus_metric",
      description: "Highlight a KPI card on screen by pulsing it. Call when narrating a specific metric so the HUD reveals it.",
      parameters: {
        type: "object",
        properties: {
          name: {
            type: "string",
            enum: ["mau", "dau_mau", "wau_mau", "w1_retention", "paid_users", "time_spent_per_dau"],
          },
        },
        required: ["name"],
      },
    },
  ], []);

  const tools = useMemo(() => ({
    get_metric: async (args: Record<string, unknown>) => {
      const name = args.name as MetricKey;
      return readMetric(name);
    },
    list_metrics: async () => {
      const keys: MetricKey[] = ["mau", "dau_mau", "wau_mau", "w1_retention", "paid_users", "time_spent_per_dau"];
      return keys.map((k) => readMetric(k));
    },
    focus_metric: async (args: Record<string, unknown>) => {
      const name = args.name as MetricKey;
      const slot = METRIC_TO_SLOT[name];
      if (!slot) return { ok: false, error: "unknown metric" };
      setRevealedSlots((prev) => new Set(prev).add(slot));
      setPulseKeys((prev) => ({ ...prev, [slot]: (prev[slot] || 0) + 1 }));
      return { ok: true, focused: name };
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [readMetric]);

  const voice = useGeminiLive({ serverVad, toolDeclarations, tools });

  // Solo/mock: cycle through the 4 states so the demo shows visual diff.
  const [soloState, setSoloState] = useState<AgentState>("idle");
  useEffect(() => {
    if (!solo) return;
    const order: AgentState[] = ["listening", "thinking", "speaking", "idle"];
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
  const [pulseKeys, setPulseKeys] = useState<Record<SlotKey, number>>({
    revenue: 0, signups: 0, mau: 0, burn: 0, runway: 0, nps: 0,
  });

  // Boot log
  useEffect(() => {
    setLog([
      { t: Date.now(), text: "Boot sequence complete. Press SPACE or click WAKE to engage Jarvis.", kind: "system" },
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

  // SPACE toggles voice
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        if (voice.enabled) voice.stop();
        else voice.start();
      } else if (e.code === "Escape" && voice.enabled) {
        voice.stop();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [voice]);

  // Solo / mock mode: rotate reveals on a fixed cadence so the demo "speaks"
  // even without a real voice session.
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

  // Reveal all cards once voice goes enabled in real mode.
  useEffect(() => {
    if (!voice.enabled || solo) return;
    setRevealedSlots(new Set(["revenue", "signups", "mau", "burn", "runway", "nps"]));
  }, [voice.enabled, solo]);

  const orbIntensity = useMemo(() => {
    const lvl = voice.ttsLevel;
    if (lvl > 0.02) return Math.min(1, lvl * 1.6);
    return 0.05 + 0.05 * Math.sin(Date.now() / 1200);
  }, [voice.ttsLevel]);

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

  const liveAgentState = toAgentState(voice.state, voice.enabled);
  const agentState: AgentState = solo ? soloState : liveAgentState;

  const stateToCore = (s: AgentState): CoreState => (s === "idle" ? "neutral" : s);

  return (
    <div className="relative w-full h-screen overflow-hidden bg-black">
      <Cockpit
        connected={solo ? true : voice.enabled}
        agentActive={solo ? true : voice.enabled}
        agentState={agentState}
        tickRate={useMock ? 0.5 : real.tickHz}
        orbIntensity={orbIntensity}
        metrics={metrics}
        log={log}
      />

      {/* Top-right control strip — wake/stop + force-state buttons */}
      <div className="absolute top-3 right-4 z-30 flex items-center gap-2 select-none">
        <div className="flex items-center gap-1 mr-2">
          {(["idle", "listening", "thinking", "speaking"] as const).map((s) => {
            const active = agentState === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => voice.forceState(stateToCore(s))}
                className="font-mono text-[9px] tracking-[0.18em] uppercase px-2 py-1 rounded-md border transition-colors"
                style={{
                  color: active ? "#46e7ff" : "rgba(127,217,255,0.55)",
                  borderColor: active ? "#46e7ff99" : "rgba(70,231,255,0.2)",
                  background: active ? "rgba(70,231,255,0.12)" : "rgba(255,255,255,0.02)",
                }}
              >
                {s}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={voice.connecting}
          onClick={() => {
            if (voice.enabled) voice.stop();
            else voice.start();
          }}
          className="font-mono text-[10px] tracking-[0.25em] uppercase px-3 py-1.5 rounded-md border border-[#46e7ff]/50 bg-[#46e7ff]/10 text-[#46e7ff] hover:bg-[#46e7ff]/20 transition-colors disabled:opacity-60"
        >
          {voice.connecting ? "…" : voice.enabled ? "STOP" : "WAKE"}
        </button>
      </div>

      {voice.error && (
        <div className="absolute top-16 right-4 z-30 max-w-sm rounded-md border border-red-400/40 bg-red-900/40 backdrop-blur px-3 py-2 font-mono text-[10px] tracking-[0.18em] uppercase text-red-200">
          {voice.error}
        </div>
      )}
    </div>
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
