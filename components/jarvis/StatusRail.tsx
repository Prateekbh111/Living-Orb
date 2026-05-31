"use client";

export interface StatusRailProps {
  connected: boolean;
  agentActive: boolean;
  tickRate: number; // hz
}

export function StatusRail({ connected, agentActive, tickRate }: StatusRailProps) {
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
  return (
    <div className="flex items-center justify-between px-4 py-2 border-y border-[#46e7ff]/20 bg-[#020a14]/80">
      <div className="flex gap-6">
        <Dot on={connected} label={connected ? "LINK ESTABLISHED" : "OFFLINE"} />
        <Dot on={agentActive} label={agentActive ? "JARVIS ONLINE" : "AGENT IDLE"} />
        <div className="text-[10px] uppercase tracking-[0.2em] mono text-[#7fd9ff]/60">
          TELEMETRY {tickRate.toFixed(1)}HZ
        </div>
      </div>
      <div className="display text-[11px] tracking-[0.4em] text-[#46e7ff]">
        ZIVON // JARVIS-MK1
      </div>
    </div>
  );
}
