"use client";
import { motion } from "framer-motion";
import type { CoreState } from "@/lib/stateMachine";
import { stateColor } from "@/lib/stateMachine";

export function SceneBg({ state }: { state: CoreState }) {
  const c = stateColor[state];
  return (
    <>
      <div className="scene" aria-hidden />
      <motion.div
        aria-hidden
        className="fixed inset-0 -z-10 pointer-events-none"
        animate={{
          background: `radial-gradient(900px 700px at 50% 50%, ${c.hue}1a, transparent 65%)`,
        }}
        transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
      />
      <div className="scanline" aria-hidden />
    </>
  );
}
