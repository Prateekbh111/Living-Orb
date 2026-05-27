"use client";
import { AnimatePresence, motion } from "framer-motion";
import type { CoreState } from "@/lib/stateMachine";
import { StateNeutral } from "./StateNeutral";
import { StateListening } from "./StateListening";
import { StateThinking } from "./StateThinking";
import { StateSpeaking } from "./StateSpeaking";

interface CoreProps {
  state: CoreState;
  micLevel: number;
}

export function Core({ state, micLevel }: CoreProps) {
  return (
    <motion.svg
      viewBox="0 0 200 200"
      width="min(72vmin, 720px)"
      height="min(72vmin, 720px)"
      aria-hidden
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 1.0, ease: [0.16, 1, 0.3, 1] }}
    >
      {/* Outer ambient halo, always present, color shifts with state */}
      <defs>
        <radialGradient id="halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.20" />
          <stop offset="60%" stopColor="currentColor" stopOpacity="0.05" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <motion.g
        animate={{
          color:
            state === "neutral"
              ? "#9cf3ff"
              : state === "listening"
              ? "#46e7ff"
              : state === "thinking"
              ? "#b59cff"
              : "#ffb547",
        }}
        transition={{ duration: 0.6, ease: "easeInOut" }}
      >
        <circle cx="100" cy="100" r="98" fill="url(#halo)" />
      </motion.g>

      <AnimatePresence mode="wait">
        <motion.g
          key={state}
          initial={{ opacity: 0, scale: 0.85 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.06 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        >
          {state === "neutral" && <StateNeutral />}
          {state === "listening" && <StateListening level={micLevel} />}
          {state === "thinking" && <StateThinking />}
          {state === "speaking" && <StateSpeaking />}
        </motion.g>
      </AnimatePresence>
    </motion.svg>
  );
}
