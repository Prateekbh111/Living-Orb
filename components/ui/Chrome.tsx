"use client";
import { motion } from "framer-motion";
import type { CoreState } from "@/lib/stateMachine";
import { stateColor } from "@/lib/stateMachine";

export function Chrome({ state, active }: { state: CoreState; active: boolean }) {
  const c = stateColor[state];
  return (
    <>
      {/* Top-left brand */}
      <div className="fixed top-6 left-8 mono text-[10px] tracking-[0.32em] text-white/55 flex items-center gap-3 select-none">
        <motion.span
          className="inline-block w-2 h-2 rounded-full"
          animate={{ background: c.hue, boxShadow: `0 0 10px ${c.hue}` }}
          transition={{ duration: 0.5 }}
        />
        ZIVON // CORE
      </div>

      {/* Top-right meta */}
      <div className="fixed top-6 right-8 mono text-[10px] tracking-[0.32em] text-white/40 select-none flex items-center gap-4">
        <span>FILE: ZVN-26-Δ</span>
        <span className="inline-block w-px h-3 bg-white/15" />
        <span style={{ color: active ? c.hue : "rgba(255,255,255,0.35)" }}>
          {active ? "LIVE" : "STANDBY"}
        </span>
      </div>

      {/* Bottom hint */}
      <div className="fixed bottom-2 left-8 mono text-[10px] tracking-[0.28em] text-white/30 select-none">
        SPACE · TOGGLE   ·   ESC · STOP
      </div>
      <div className="fixed bottom-2 right-8 mono text-[10px] tracking-[0.28em] text-white/30 select-none">
        PROJECT ZIVON / JARVIS CHALLENGE
      </div>
    </>
  );
}
