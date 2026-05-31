"use client";
import { Orb } from "./Orb";
import { MetricCard, type MetricCardProps } from "./MetricCard";
import { AgentLogTicker, type LogEntry } from "./AgentLogTicker";
import { StatusRail } from "./StatusRail";
import type { AgentState } from "@/hooks/useLiveKitRoom";

// Maps agent state → visual signature for orb + reticles.
// Each state pushes a different hue/glow/spin so the four read distinctly.
const STATE_VISUAL: Record<AgentState, {
  hue: string;          // primary stroke
  label: string;        // top-of-orb label
  glow: number;         // outer reticle glow multiplier
  spinSec: number;      // dashed ring rotation period
  spinDir: 1 | -1;
  coreState: "neutral" | "listening" | "thinking" | "speaking";
}> = {
  idle:      { hue: "70, 231, 255",  label: "STANDBY",    glow: 0.4, spinSec: 90, spinDir:  1, coreState: "neutral"   },
  listening: { hue: "70, 231, 255",  label: "LISTENING",  glow: 1.0, spinSec: 30, spinDir:  1, coreState: "listening" },
  thinking:  { hue: "181, 156, 255", label: "PROCESSING", glow: 1.3, spinSec: 12, spinDir: -1, coreState: "thinking"  },
  speaking:  { hue: "255, 181, 71",  label: "RESPONDING", glow: 1.6, spinSec: 18, spinDir:  1, coreState: "speaking"  },
};

interface SignalPanelProps {
  title: string;
  rows: { label: string; value: string }[];
  align?: "left" | "right";
}

function SignalPanel({ title, rows, align = "left" }: SignalPanelProps) {
  return (
    <div className="relative border border-[#46e7ff]/25 bg-[#06141f]/60 backdrop-blur-sm p-3 flex-1 min-h-0 overflow-hidden">
      <span className="absolute -top-px -left-px w-2 h-2 border-t border-l border-[#46e7ff]" />
      <span className="absolute -top-px -right-px w-2 h-2 border-t border-r border-[#46e7ff]" />
      <span className="absolute -bottom-px -left-px w-2 h-2 border-b border-l border-[#46e7ff]" />
      <span className="absolute -bottom-px -right-px w-2 h-2 border-b border-r border-[#46e7ff]" />
      <div className={`text-[10px] uppercase tracking-[0.18em] text-[#7fd9ff]/70 mono mb-2 ${align === "right" ? "text-right" : ""}`}>
        {`// ${title}`}
      </div>
      <div className="flex flex-col gap-1.5 mono text-[11px]">
        {rows.map((r, i) => (
          <div key={i} className={`flex items-baseline justify-between gap-2 ${align === "right" ? "flex-row-reverse" : ""}`}>
            <span className="text-[#e8f9ff]/85 truncate">{r.label}</span>
            <span className="text-[#00ffd0] tabular-nums shrink-0">{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface CockpitProps {
  metrics: {
    revenue: MetricCardProps;
    signups: MetricCardProps;
    mau: MetricCardProps;
    burn: MetricCardProps;
    runway: MetricCardProps;
    nps: MetricCardProps;
  };
  log: LogEntry[];
  connected: boolean;
  agentActive: boolean;
  agentState: AgentState;
  onForceState?: (s: AgentState) => void;
  tickRate: number;
  orbIntensity: number;
}

export function Cockpit({ metrics, log, connected, agentActive, agentState, onForceState, tickRate, orbIntensity }: CockpitProps) {
  const v = STATE_VISUAL[agentState];
  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden">
      {/* background grid + glow */}
      <div className="scene pointer-events-none" />

      <div className="shrink-0">
        <StatusRail connected={connected} agentActive={agentActive} agentState={agentState} tickRate={tickRate} onForceState={onForceState} />
      </div>

      <div className="flex-1 grid grid-cols-12 gap-2 p-3 min-h-0 min-w-0">
        {/* LEFT column */}
        <div className="col-span-3 flex flex-col gap-2 min-h-0 min-w-0">
          <MetricCard {...metrics.revenue} />
          <MetricCard {...metrics.signups} />
          <MetricCard {...metrics.mau} />
          <SignalPanel
            title="ACQUISITION CHANNELS"
            rows={[
              { label: "Organic", value: "41%" },
              { label: "Paid", value: "33%" },
              { label: "Referral", value: "18%" },
              { label: "Direct", value: "8%" },
            ]}
          />
        </div>

        {/* CENTER orb */}
        <div className="col-span-6 relative flex items-center justify-center min-h-0 min-w-0 overflow-hidden">
          <Orb intensity={orbIntensity} state={v.coreState} />

          {/* outer reticle: thin ring — reacts to audio + state */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div
              className="w-[84%] aspect-square rounded-full border transition-[transform,border-color,box-shadow] duration-300 ease-out"
              style={{
                transform: `scale(${1 + orbIntensity * 0.04})`,
                borderColor: `rgba(${v.hue}, ${0.12 + orbIntensity * 0.45 * v.glow})`,
                boxShadow: `0 0 ${8 + orbIntensity * 36 * v.glow}px rgba(${v.hue}, ${orbIntensity * 0.35 * v.glow})`,
              }}
            />
          </div>
          {/* dashed tick ring — spin speed + direction differ per state */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div
              className="w-[78%] aspect-square rounded-full border border-dashed transition-[transform,border-color] duration-300 ease-out"
              style={{
                transform: `scale(${1 + orbIntensity * 0.06})`,
                borderColor: `rgba(${v.hue}, ${0.25 + orbIntensity * 0.55})`,
                animation: `spin ${v.spinSec}s linear infinite ${v.spinDir === -1 ? "reverse" : ""}`.trim(),
              }}
            />
          </div>
          {/* dashed inner — contracts on burst, counter-rotates relative to outer */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div
              className="w-[58%] aspect-square rounded-full border border-dashed transition-[transform,border-color] duration-300 ease-out"
              style={{
                transform: `scale(${1 - orbIntensity * 0.08})`,
                borderColor: `rgba(${v.hue}, ${0.15 + orbIntensity * 0.5})`,
                animation: `spin ${v.spinSec * 1.6}s linear infinite ${v.spinDir === 1 ? "reverse" : ""}`.trim(),
              }}
            />
          </div>

          {/* corner reticles — tint to state */}
          {(["tl", "tr", "bl", "br"] as const).map((pos) => {
            const cls =
              pos === "tl" ? "top-2 left-2 border-t border-l" :
              pos === "tr" ? "top-2 right-2 border-t border-r" :
              pos === "bl" ? "bottom-2 left-2 border-b border-l" :
                              "bottom-2 right-2 border-b border-r";
            return (
              <span
                key={pos}
                className={`absolute w-6 h-6 pointer-events-none ${cls}`}
                style={{ borderColor: `rgba(${v.hue}, 0.6)` }}
              />
            );
          })}

          {/* top + bottom labels */}
          <div
            className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 display text-[10px] tracking-[0.5em] transition-colors duration-300"
            style={{ color: `rgba(${v.hue}, 0.9)` }}
          >
            CORE // {v.label}
          </div>
          <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 display text-[10px] tracking-[0.5em] text-[#46e7ff]/80">
            CORE // J.A.R.V.I.S
          </div>

          {/* side coordinate strips */}
          <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 mono text-[9px] text-[#46e7ff]/40 leading-tight">
            <div>N 40°42′46″</div>
            <div className="mt-1">W 74°00′21″</div>
          </div>
          <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 mono text-[9px] text-[#46e7ff]/40 text-right leading-tight">
            <div>ALT 0.000km</div>
            <div className="mt-1">VEC 0.000</div>
          </div>
        </div>

        {/* RIGHT column */}
        <div className="col-span-3 flex flex-col gap-2 min-h-0 min-w-0">
          <MetricCard {...metrics.burn} align="right" />
          <MetricCard {...metrics.runway} align="right" />
          <MetricCard {...metrics.nps} align="right" />
          <SignalPanel
            title="OPS PRIORITY"
            align="right"
            rows={[
              { label: "Reduce CAC", value: "P0" },
              { label: "Ship onboarding v2", value: "P1" },
              { label: "Hire SRE", value: "P2" },
              { label: "Negotiate vendor", value: "P3" },
            ]}
          />
        </div>
      </div>

      {/* bottom ticker — fills remaining space cleanly to viewport edge */}
      <div className="shrink-0 px-3 pb-3 h-40">
        <AgentLogTicker entries={log} />
      </div>

      <div className="scanline" />
    </div>
  );
}
