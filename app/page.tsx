"use client";
import { useEffect, useState } from "react";
import { AgentAudioVisualizerAura } from "@/components/agents-ui/agent-audio-visualizer-aura";
import { Button } from "@/components/ui/button";
import { useVoiceSession } from "@/hooks/useVoiceSession";
import { useMicLevel } from "@/hooks/useMicLevel";
import type { CoreState } from "@/lib/stateMachine";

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
    <main className="relative h-full w-full overflow-hidden flex flex-col items-center justify-center gap-10 bg-[#03060c]">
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
      />
      <Button
        variant={voice.enabled ? "destructive" : "default"}
        size="lg"
        onClick={() => (voice.enabled ? voice.stop() : voice.start())}
      >
        {voice.enabled ? "Stop Jarvis" : "Start Jarvis"}
      </Button>
    </main>
  );
}
