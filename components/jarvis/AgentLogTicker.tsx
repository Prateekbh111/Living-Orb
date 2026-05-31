"use client";

export interface LogEntry {
  t: number; // ms epoch
  text: string;
  kind?: "narration" | "system" | "alert";
}

export function AgentLogTicker({ entries }: { entries: LogEntry[] }) {
  const fmt = (t: number) => {
    const d = new Date(t);
    return d.toTimeString().slice(0, 8);
  };
  return (
    <div className="relative border border-[#46e7ff]/25 bg-[#06141f]/60 backdrop-blur-sm px-3 py-2 h-full overflow-hidden">
      <span className="absolute -top-px -left-px w-2 h-2 border-t border-l border-[#46e7ff]" />
      <span className="absolute -top-px -right-px w-2 h-2 border-t border-r border-[#46e7ff]" />
      <span className="absolute -bottom-px -left-px w-2 h-2 border-b border-l border-[#46e7ff]" />
      <span className="absolute -bottom-px -right-px w-2 h-2 border-b border-r border-[#46e7ff]" />

      <div className="text-[10px] uppercase tracking-[0.18em] text-[#7fd9ff]/70 mono mb-2 flex justify-between">
        <span>// AGENT FEED</span>
        <span className="text-[#00ffd0]">● LIVE</span>
      </div>
      <div className="flex flex-col-reverse gap-1 overflow-hidden mono text-[11px]">
        {entries.slice(-12).map((e, i) => {
          const color =
            e.kind === "alert" ? "text-[#ff7b54]" : e.kind === "system" ? "text-[#7fd9ff]/60" : "text-[#e8f9ff]";
          return (
            <div key={`${e.t}-${i}`} className="flex gap-2">
              <span className="text-[#7fd9ff]/40">{fmt(e.t)}</span>
              <span className="text-[#46e7ff]/60">›</span>
              <span className={color}>{e.text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
