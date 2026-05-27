"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { useGeminiLive } from "@/hooks/useGeminiLive";
import { useMicLevel } from "@/hooks/useMicLevel";
import type { CoreState } from "@/lib/stateMachine";

const CoreScene = dynamic(
  () => import("@/components/three/CoreScene").then((m) => m.CoreScene),
  { ssr: false },
);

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
  const voice = useGeminiLive();
  const mic = useMicLevel({ enabled: voice.enabled });
  const demoState = useDemoCycle(!voice.enabled);
  const state: CoreState = voice.enabled ? voice.state : demoState;
  const level = state === "speaking" ? voice.ttsLevel : mic.level;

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
    <main className="relative h-screen w-full overflow-hidden bg-[#03060c]">
      {/* 3D scene fills viewport */}
      <div className="fixed inset-0 w-screen h-screen">
        <CoreScene state={state} level={level} />
      </div>

      {/* Vignette + grain overlay */}
      <div className="pointer-events-none absolute inset-0 z-10 mix-blend-overlay opacity-40 [background:radial-gradient(ellipse_at_center,transparent_30%,#000_100%)]" />

      {/* Top brand */}
      <div className="absolute top-6 left-8 z-20 font-mono text-[10px] tracking-[0.4em] text-white/55 flex items-center gap-3 select-none">
        <span
          className="inline-block w-2 h-2 rounded-full"
          style={{
            background:
              state === "thinking"
                ? "#b59cff"
                : state === "speaking"
                ? "#ffb547"
                : "#46e7ff",
            boxShadow: `0 0 12px currentColor`,
          }}
        />
        ZIVON // CORE
      </div>
      <div className="absolute top-6 right-8 z-20 font-mono text-[10px] tracking-[0.4em] text-white/35 select-none">
        FILE: ZVN-26-Δ · {voice.enabled ? "LIVE" : "STANDBY"}
      </div>

      {/* Transcript panel */}
      <div className="absolute bottom-28 left-1/2 -translate-x-1/2 z-20 w-full max-w-2xl px-6 min-h-[120px] flex flex-col gap-3 pointer-events-none">
        {voice.transcript && (
          <div className="text-right">
            <div className="font-mono text-[10px] uppercase tracking-[0.35em] text-cyan-300/70 mb-1">
              YOU
            </div>
            <div className="text-base text-white/90 leading-snug">
              {voice.transcript}
            </div>
          </div>
        )}
        {voice.reply && (
          <div className="text-left">
            <div className="font-mono text-[10px] uppercase tracking-[0.35em] text-amber-300/80 mb-1">
              JARVIS
            </div>
            <div className="text-base text-white/85 leading-snug">
              {voice.reply}
            </div>
          </div>
        )}
      </div>

      {/* Control */}
      <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20">
        <Button
          variant={voice.enabled ? "destructive" : "default"}
          size="lg"
          onClick={() => (voice.enabled ? voice.stop() : voice.start())}
          className="font-mono tracking-[0.25em] uppercase rounded-full px-7"
        >
          {voice.enabled ? "Stop" : "Wake Jarvis"}
        </Button>
      </div>

      {/* Bottom edge hint */}
      <div className="absolute bottom-2 left-8 z-20 font-mono text-[9px] tracking-[0.32em] text-white/30 select-none">
        SPACE · TOGGLE   ESC · STOP
      </div>

      {voice.error && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-30 text-xs text-red-400 font-mono">
          {voice.error}
        </div>
      )}
    </main>
  );
}
