"use client";
import type { AgentState } from "@/hooks/useLiveKitRoom";

export interface StatusRailProps {
  connected: boolean;
  agentActive: boolean;
  agentState: AgentState;
  tickRate: number; // hz
  onForceState?: (s: AgentState) => void;
}

const STATE_PILL: Record<AgentState, { color: string; bg: string; label: string }> = {
  idle:      { color: "#7fd9ff", bg: "rgba(70,231,255,0.08)",  label: "IDLE"       },
  listening: { color: "#46e7ff", bg: "rgba(70,231,255,0.18)",  label: "LISTENING"  },
  thinking:  { color: "#b59cff", bg: "rgba(181,156,255,0.18)", label: "THINKING"   },
  speaking:  { color: "#ffb547", bg: "rgba(255,181,71,0.18)",  label: "SPEAKING"   },
};

const FORCE_ORDER: AgentState[] = ["idle", "listening", "thinking", "speaking"];

export function StatusRail({
  connected,
  agentActive,
  agentState,
  tickRate,
  onForceState,
}: StatusRailProps) {
  const Dot = ({ on, label }: { on: boolean; label: string }) => (
    <div className="flex items-center gap-2">
      <span
        className={`inline-block w-1.5 h-1.5 rounded-full ${
          on ? "bg-[#00ffd0] shadow-[0_0_8px_#00ffd0]" : "bg-[#ff7b54]"
        }`}
      />
      <span className="text-[10px] uppercase tracking-[0.2em] mono text-[#7fd9ff]/80">{label}</span>
    </div>
  );
  const pill = STATE_PILL[agentState];
  const pulse = agentState !== "idle";
  return (
    <div className="flex items-center justify-between px-4 py-2 border-y border-[#46e7ff]/20 bg-[#020a14]/80">
      <div className="flex gap-6 items-center">
        <Dot on={connected} label={connected ? "LINK ESTABLISHED" : "OFFLINE"} />
        <Dot on={agentActive} label={agentActive ? "JARVIS ONLINE" : "AGENT IDLE"} />
        <div
          className="flex items-center gap-2 px-2 py-0.5 border mono text-[10px] uppercase tracking-[0.2em] transition-colors duration-300"
          style={{
            color: pill.color,
            borderColor: pill.color + "66",
            background: pill.bg,
          }}
        >
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full ${pulse ? "animate-pulse" : ""}`}
            style={{ background: pill.color, boxShadow: `0 0 8px ${pill.color}` }}
          />
          {pill.label}
        </div>
        <div className="text-[10px] uppercase tracking-[0.2em] mono text-[#7fd9ff]/60">
          TELEMETRY {tickRate.toFixed(1)}HZ
        </div>
      </div>
      <div className="flex items-center gap-4">
        {onForceState && (
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] uppercase tracking-[0.2em] mono text-[#7fd9ff]/50 mr-1">
              FORCE
            </span>
            {FORCE_ORDER.map((s) => {
              const p = STATE_PILL[s];
              const active = agentState === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => onForceState(s)}
                  className="px-2 py-0.5 border mono text-[10px] uppercase tracking-[0.2em] transition-colors"
                  style={{
                    color: active ? p.color : "rgba(127,217,255,0.55)",
                    borderColor: active ? p.color + "aa" : "rgba(70,231,255,0.2)",
                    background: active ? p.bg : "transparent",
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        )}
        <div className="display text-[11px] tracking-[0.4em] text-[#46e7ff]">
          ZIVON // JARVIS-MK1
        </div>
      </div>
    </div>
  );
}
