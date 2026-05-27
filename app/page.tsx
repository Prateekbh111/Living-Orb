"use client";
import { useEffect, useState } from "react";
import { AgentAudioVisualizerAura } from "@/components/agents-ui/agent-audio-visualizer-aura";
import { Core } from "@/components/core/Core";
import { SceneBg } from "@/components/scene/SceneBg";
import { StatusLine } from "@/components/ui/StatusLine";
import { Chrome } from "@/components/ui/Chrome";
import { useVoiceSession } from "@/hooks/useVoiceSession";
import { useMicLevel } from "@/hooks/useMicLevel";
import { motion, AnimatePresence } from "framer-motion";
import type { CoreState } from "@/lib/stateMachine";

// Demo cycler — runs when user hasn't started voice session yet.
function useDemoCycle(enabled: boolean) {
  const [state, setState] = useState<CoreState>("neutral");
  useEffect(() => {
    if (!enabled) return;
    const sequence: { s: CoreState; ms: number }[] = [
      { s: "neutral", ms: 3000 },
      { s: "listening", ms: 3500 },
      { s: "thinking", ms: 2200 },
      { s: "speaking", ms: 3200 },
    ];
    let i = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setState(sequence[i].s);
      timer = setTimeout(() => {
        i = (i + 1) % sequence.length;
        tick();
      }, sequence[i].ms);
    };
    tick();
    return () => clearTimeout(timer);
  }, [enabled]);
  return state;
}

export default function Page() {
  const voice = useVoiceSession();
  const mic = useMicLevel({ enabled: voice.enabled });
  const demoState = useDemoCycle(!voice.enabled);
  const state: CoreState = voice.enabled ? voice.state : demoState;
  const [booted, setBooted] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setBooted(true), 1200);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (voice.enabled) voice.stop();
        else voice.start();
      } else if (e.code === "Escape" && voice.enabled) {
        voice.stop();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [voice]);

  return (
    <main className="relative h-full w-full overflow-hidden">
      <SceneBg state={state} />
      <Chrome state={state} active={voice.enabled} />

      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="relative">
          <AgentAudioVisualizerAura
            size="xl"
            state={state}
            color={
              state === "thinking"
                ? "#B59CFF"
                : state === "speaking"
                ? "#FFB547"
                : "#46E7FF"
            }
            colorShift={0.15}
            themeMode="dark"
            level={mic.level}
            className="opacity-90"
          />
          <div className="absolute inset-0 flex items-center justify-center mix-blend-screen">
            <Core state={state} micLevel={mic.level} />
          </div>
        </div>
      </div>

      <StatusLine state={state} transcript={voice.transcript} reply={voice.reply} />

      <AnimatePresence>
        {!voice.enabled && booted && (
          <motion.button
            key="cta"
            onClick={() => voice.start()}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-28 left-1/2 -translate-x-1/2 mono text-[11px] tracking-[0.32em] text-white/80 px-5 py-3 border border-white/15 backdrop-blur-sm bg-white/[0.03] hover:bg-white/[0.07] hover:border-white/30 transition-colors rounded-full cursor-pointer"
          >
            ▸ TAP TO WAKE ZIVON
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!booted && (
          <motion.div
            key="boot"
            className="fixed inset-0 z-40 flex items-center justify-center bg-[#03060c]"
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8 }}
          >
            <div className="mono text-[10px] tracking-[0.4em] text-white/60 flicker">
              INITIALIZING CORE · PROJECT ZIVON
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
