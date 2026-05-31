"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "framer-motion";

export interface MetricCardProps {
  label: string;
  value: string;
  delta?: number;
  history?: number[];
  unit?: string;
  align?: "left" | "right";
  revealed?: boolean; // false -> show placeholder; true -> animate value in
  pulseKey?: string | number; // bump to retrigger flash even when revealed
}

function Sparkline({ data, animate }: { data: number[]; animate: boolean }) {
  const reduce = useReducedMotion();
  const { d, h } = useMemo(() => {
    if (data.length < 2) return { d: "", h: 28 };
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
      <motion.path
        d={d}
        fill="none"
        stroke="#46e7ff"
        strokeWidth="1"
        opacity="0.85"
        initial={animate && !reduce ? { pathLength: 0 } : undefined}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      />
      <path d={`${d} L100,${h} L0,${h} Z`} fill="#46e7ff" opacity="0.08" />
    </svg>
  );
}

const SCRAMBLE_CHARS = "0123456789ABCDEFXZ#@%/";
function scramble(target: string, progress: number): string {
  // progress 0..1: 0 = full noise, 1 = full target
  if (progress >= 1) return target;
  let out = "";
  for (let i = 0; i < target.length; i++) {
    const ch = target[i];
    if (ch === " " || ch === "," || ch === "." || ch === "/" || ch === "%" || ch === "₹" || ch === "—") {
      out += ch;
      continue;
    }
    const revealAt = i / target.length;
    if (progress > revealAt) out += ch;
    else out += SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
  }
  return out;
}

function ScrambleValue({ value, animate }: { value: string; animate: boolean }) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(animate && !reduce ? scramble(value, 0) : value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!animate || reduce) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    const duration = 700;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setDisplay(scramble(value, progress));
      if (progress < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [value, animate, reduce]);

  return <>{display}</>;
}

const PLACEHOLDER = "·· ···";

export function MetricCard({
  label,
  value,
  delta,
  history = [],
  unit,
  align = "left",
  revealed = true,
  pulseKey,
}: MetricCardProps) {
  const reduce = useReducedMotion();
  const wasRevealed = useRef(false);
  const [animTrigger, setAnimTrigger] = useState(0);

  useEffect(() => {
    if (revealed && !wasRevealed.current) {
      wasRevealed.current = true;
      setAnimTrigger((n) => n + 1);
    }
  }, [revealed]);

  useEffect(() => {
    if (pulseKey === undefined || !revealed) return;
    setAnimTrigger((n) => n + 1);
  }, [pulseKey, revealed]);

  const deltaColor = delta === undefined ? "" : delta >= 0 ? "text-[#00ffd0]" : "text-[#ff7b54]";
  const deltaSign = delta === undefined ? "" : delta >= 0 ? "▲" : "▼";

  const cornerCls = revealed
    ? "border-[#46e7ff]"
    : "border-[#46e7ff]/35";
  const cardBorderCls = revealed
    ? "border-[#46e7ff]/45"
    : "border-[#46e7ff]/15";

  return (
    <motion.div
      className={`relative border ${cardBorderCls} bg-[#06141f]/60 backdrop-blur-sm px-2.5 py-2 overflow-hidden min-w-0 transition-colors duration-300`}
      animate={
        reduce
          ? undefined
          : revealed
          ? { boxShadow: "0 0 0px rgba(70,231,255,0)" }
          : { boxShadow: "0 0 0px rgba(70,231,255,0)" }
      }
    >
      {/* flash overlay on reveal/pulse */}
      <AnimatePresence>
        {animTrigger > 0 && (
          <motion.div
            key={animTrigger}
            initial={{ opacity: 0.55 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
            className="absolute inset-0 bg-[#46e7ff]/15 pointer-events-none"
          />
        )}
      </AnimatePresence>

      {/* corner brackets */}
      <span className={`absolute -top-px -left-px w-2 h-2 border-t border-l ${cornerCls}`} />
      <span className={`absolute -top-px -right-px w-2 h-2 border-t border-r ${cornerCls}`} />
      <span className={`absolute -bottom-px -left-px w-2 h-2 border-b border-l ${cornerCls}`} />
      <span className={`absolute -bottom-px -right-px w-2 h-2 border-b border-r ${cornerCls}`} />

      <div className={`flex justify-between items-baseline text-[10px] uppercase tracking-[0.18em] mono ${revealed ? "text-[#7fd9ff]/85" : "text-[#7fd9ff]/40"} ${align === "right" ? "flex-row-reverse" : ""}`}>
        <span>{label}</span>
        {revealed && delta !== undefined && (
          <span className={`${deltaColor} mono text-[10px]`}>
            {deltaSign} {Math.abs(delta).toFixed(1)}%
          </span>
        )}
      </div>

      <div className={`mt-0.5 display text-lg tabular-nums truncate ${align === "right" ? "text-right" : ""} ${revealed ? "text-[#e8f9ff]" : "text-[#46e7ff]/35"}`}>
        {revealed ? (
          <>
            <ScrambleValue value={value} animate={animTrigger > 0} />
            {unit && <span className="text-[10px] text-[#7fd9ff]/60 ml-1">{unit}</span>}
          </>
        ) : (
          <span aria-hidden>{PLACEHOLDER}</span>
        )}
      </div>

      <div className="mt-0.5 h-7">
        {revealed && history.length > 1 ? (
          <Sparkline data={history} animate={animTrigger > 0} />
        ) : (
          <div className="h-px w-full bg-[#46e7ff]/15 mt-3" />
        )}
      </div>
    </motion.div>
  );
}
