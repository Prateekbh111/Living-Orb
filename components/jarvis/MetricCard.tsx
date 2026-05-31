"use client";
import { useMemo } from "react";

export interface MetricCardProps {
  label: string;
  value: string;
  delta?: number; // percent
  history?: number[]; // sparkline data
  unit?: string;
  align?: "left" | "right";
}

function Sparkline({ data }: { data: number[] }) {
  const { d, h } = useMemo(() => {
    if (data.length < 2) return { d: "", h: 40 };
    const w = 100, h = 28;
    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || 1;
    const step = w / (data.length - 1);
    const pts = data.map((v, i) => {
      const x = i * step;
      const y = h - ((v - min) / range) * h;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return { d: `M${pts.join(" L")}`, h };
  }, [data]);
  return (
    <svg viewBox="0 0 100 28" className="w-full" preserveAspectRatio="none" style={{ height: 28 }}>
      <path d={d} fill="none" stroke="#46e7ff" strokeWidth="1" opacity="0.85" />
      <path d={`${d} L100,${h} L0,${h} Z`} fill="#46e7ff" opacity="0.08" />
    </svg>
  );
}

export function MetricCard({ label, value, delta, history = [], unit, align = "left" }: MetricCardProps) {
  const deltaColor = delta === undefined ? "" : delta >= 0 ? "text-[#00ffd0]" : "text-[#ff7b54]";
  const deltaSign = delta === undefined ? "" : delta >= 0 ? "▲" : "▼";
  return (
    <div className="relative border border-[#46e7ff]/25 bg-[#06141f]/60 backdrop-blur-sm px-2.5 py-2 overflow-hidden min-w-0">
      {/* corner brackets */}
      <span className="absolute -top-px -left-px w-2 h-2 border-t border-l border-[#46e7ff]" />
      <span className="absolute -top-px -right-px w-2 h-2 border-t border-r border-[#46e7ff]" />
      <span className="absolute -bottom-px -left-px w-2 h-2 border-b border-l border-[#46e7ff]" />
      <span className="absolute -bottom-px -right-px w-2 h-2 border-b border-r border-[#46e7ff]" />

      <div className={`flex justify-between items-baseline text-[10px] uppercase tracking-[0.18em] text-[#7fd9ff]/70 mono ${align === "right" ? "flex-row-reverse" : ""}`}>
        <span>{label}</span>
        {delta !== undefined && (
          <span className={`${deltaColor} mono text-[10px]`}>
            {deltaSign} {Math.abs(delta).toFixed(1)}%
          </span>
        )}
      </div>
      <div className={`mt-0.5 display text-lg text-[#e8f9ff] tabular-nums truncate ${align === "right" ? "text-right" : ""}`}>
        {value}
        {unit && <span className="text-[10px] text-[#7fd9ff]/60 ml-1">{unit}</span>}
      </div>
      {history.length > 1 && <div className="mt-0.5"><Sparkline data={history} /></div>}
    </div>
  );
}
