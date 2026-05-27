"use client";
import { motion, AnimatePresence } from "framer-motion";
import type { CoreState } from "@/lib/stateMachine";
import { stateColor, stateLabel } from "@/lib/stateMachine";

export function StatusLine({
  state,
  transcript,
  reply,
}: {
  state: CoreState;
  transcript: string;
  reply: string;
}) {
  const c = stateColor[state];
  const sub =
    state === "listening" && transcript
      ? transcript
      : state === "speaking" && reply
      ? reply
      : state === "thinking"
      ? "…"
      : null;

  return (
    <div className="fixed bottom-10 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3 pointer-events-none select-none">
      <motion.div
        className="mono text-[11px] tracking-[0.32em] flex items-center gap-2"
        animate={{ color: c.hue, opacity: [0.45, 0.85, 0.45] }}
        transition={{
          color: { duration: 0.5 },
          opacity: { duration: 2.4, repeat: Infinity, ease: "easeInOut" },
        }}
      >
        <motion.span
          className="inline-block w-1.5 h-1.5 rounded-full"
          animate={{ background: c.hue, boxShadow: `0 0 12px ${c.hue}` }}
          transition={{ duration: 0.5 }}
        />
        {stateLabel[state]}
      </motion.div>
      <AnimatePresence mode="wait">
        {sub && (
          <motion.div
            key={sub}
            className="text-sm text-white/70 max-w-[min(80vw,640px)] text-center leading-snug"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 0.85, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.3 }}
          >
            {sub}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
