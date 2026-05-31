"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { useGeminiLive as useLiveKitVoice } from "@/hooks/useGeminiLive";
import { useMicLevel } from "@/hooks/useMicLevel";
import { stateColor, stateLabel, type CoreState } from "@/lib/stateMachine";
import { DEFAULT_SHAPE, type ShapeParams } from "@/lib/shapes";
import { DevPanel } from "@/components/DevPanel";

const SHAPE_KEY = "zivon.shape.v1";

const CoreScene = dynamic(
  () => import("@/components/three/CoreScene").then((m) => m.CoreScene),
  { ssr: false },
);

const STATE_HINT: Record<CoreState, string> = {
  neutral: "Ready. Press Wake or tap Space.",
  listening: "I'm listening. Speak naturally.",
  thinking: "Working on it…",
  speaking: "Replying. Tap Stop to interrupt.",
};

const EXAMPLES = [
  "What's on my calendar today?",
  "Summarize the last email from Aman.",
  "What's the weather in Bangalore?",
];

export default function Page() {
  const [serverVad, setServerVad] = useState(true);
  const voice = useLiveKitVoice({ serverVad });
  const mic = useMicLevel({ enabled: voice.enabled });
  const reduce = useReducedMotion();

  const rawState: CoreState = voice.enabled ? voice.state : "neutral";
  const state: CoreState =
    rawState === "listening" && !voice.userSpeaking ? "neutral" : rawState;
  const rawLevel = state === "speaking" ? voice.ttsLevel : mic.level;
  const level = reduce ? 0 : rawLevel;
  const color = stateColor[state];

  const [showHelp, setShowHelp] = useState(true);
  const [showDev, setShowDev] = useState(false);
  const [shape, setShape] = useState<ShapeParams>(DEFAULT_SHAPE);

  // Load shape from localStorage on mount.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SHAPE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ShapeParams>;
        setShape({ ...DEFAULT_SHAPE, ...parsed });
      }
    } catch {}
  }, []);
  // Persist on change.
  useEffect(() => {
    try {
      localStorage.setItem(SHAPE_KEY, JSON.stringify(shape));
    } catch {}
  }, [shape]);

  const enterFullscreen = () => {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    const req = el.requestFullscreen ?? el.webkitRequestFullscreen;
    if (req && !document.fullscreenElement) {
      req.call(el).catch(() => {});
    }
  };

  const wake = () => {
    enterFullscreen();
    voice.start();
    setShowHelp(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inField =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (e.code === "Backquote" && !inField) {
        e.preventDefault();
        setShowDev((v) => !v);
        return;
      }
      if (e.code === "Space" && !inField) {
        e.preventDefault();
        if (voice.enabled) voice.stop();
        else wake();
      } else if (e.code === "Escape" && voice.enabled) {
        voice.stop();
      } else if (e.code === "Escape" && showHelp) {
        setShowHelp(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice, showHelp]);

  const isMicDenied =
    !!voice.error && /permission|denied|notallowed/i.test(voice.error);

  return (
    <main className="relative h-screen w-full overflow-hidden bg-[#000000]">
      {/* 3D scene */}
      <div
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ width: "90vw", height: "90vh" }}
      >
        <CoreScene state={state} level={level} shape={shape} dynamicFn={voice.dynamicFn} />
      </div>

      {/* Vignette */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 mix-blend-overlay opacity-40 [background:radial-gradient(ellipse_at_center,transparent_30%,#000_100%)]"
      />

      {/* Top brand */}
      <header className="absolute top-6 left-8 z-20 flex items-center gap-3 select-none">
        <span
          aria-hidden
          className="inline-block w-2 h-2 rounded-full transition-colors duration-500"
          style={{ background: color.hue, boxShadow: `0 0 12px ${color.hue}` }}
        />
        <div className="flex flex-col leading-tight">
          <span className="font-mono text-[10px] tracking-[0.4em] text-white/75">
            ZIVON · CORE
          </span>
          <span className="font-mono text-[9px] tracking-[0.28em] text-white/35">
            Voice-only AI presence
          </span>
        </div>
      </header>

      {/* Top-right: keyboard hint + live status */}
      <div className="absolute top-6 right-8 z-20 flex items-center gap-2 select-none">
        {/* Force-state quick buttons */}
        <div className="flex items-center gap-1 mr-2">
          {(["neutral", "listening", "thinking", "speaking"] as const).map((s) => {
            const c = stateColor[s];
            const active = state === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => voice.forceState(s)}
                className="font-mono text-[9px] tracking-[0.18em] uppercase px-2 py-1 rounded-md border transition-colors"
                style={{
                  color: active ? c.hue : "rgba(255,255,255,0.55)",
                  borderColor: active ? `${c.hue}99` : "rgba(255,255,255,0.12)",
                  background: active ? `${c.hue}1f` : "rgba(255,255,255,0.03)",
                }}
              >
                {s}
              </button>
            );
          })}
        </div>
        <kbd className="font-mono text-[10px] tracking-[0.25em] text-white/70 px-2.5 py-1 rounded-md border border-white/15 bg-white/[0.04] backdrop-blur-sm">
          SPACE
        </kbd>
        <span className="font-mono text-[10px] tracking-[0.25em] text-white/45">
          {voice.enabled ? "to stop" : "to wake"}
        </span>
        <span
          className="ml-3 font-mono text-[10px] tracking-[0.3em] px-2.5 py-1 rounded-md border"
          style={{
            color: voice.enabled ? color.hue : "rgba(255,255,255,0.45)",
            borderColor: voice.enabled
              ? `${color.hue}55`
              : "rgba(255,255,255,0.12)",
            background: voice.enabled ? `${color.hue}11` : "rgba(255,255,255,0.03)",
          }}
        >
          {voice.enabled ? "MIC LIVE" : "MIC OFF"}
        </span>
        <button
          type="button"
          onClick={() => setShowDev((v) => !v)}
          aria-label="Toggle dev panel"
          className="ml-1 w-9 h-9 rounded-md border border-white/15 bg-white/[0.04] backdrop-blur-sm flex items-center justify-center text-white/60 hover:text-white hover:border-white/35 transition-colors"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>

      {/* First-run onboarding card */}
      {showHelp && !voice.enabled && (
        <div
          role="dialog"
          aria-label="Welcome to Zivon Core"
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-[58%] z-30 w-[min(420px,calc(100%-2rem))] rounded-2xl border border-white/10 bg-[#070d18cc] backdrop-blur-xl p-6 shadow-[0_30px_80px_rgba(0,0,0,0.45)]"
        >
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <div className="font-mono text-[10px] tracking-[0.32em] text-cyan-200/70 mb-1">
                FIRST TIME?
              </div>
              <h2 className="text-lg text-white font-medium leading-tight">
                Talk to Zivon. No textbox.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="text-white/50 hover:text-white/90 transition-colors text-sm leading-none p-1 -m-1"
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>

          <ul className="space-y-2.5 text-[13px] text-white/80 leading-relaxed">
            {(["neutral", "listening", "thinking", "speaking"] as CoreState[]).map(
              (s) => (
                <li key={s} className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className="inline-block w-2 h-2 rounded-full shrink-0"
                    style={{
                      background: stateColor[s].hue,
                      boxShadow: `0 0 8px ${stateColor[s].hue}`,
                    }}
                  />
                  <span className="font-mono text-[10px] tracking-[0.22em] text-white/55 w-20 shrink-0">
                    {s.toUpperCase()}
                  </span>
                  <span>{STATE_HINT[s]}</span>
                </li>
              ),
            )}
          </ul>

          <div className="mt-5 pt-4 border-t border-white/8 text-[12px] text-white/55">
            Try saying: <span className="text-white/80">"{EXAMPLES[0]}"</span>
          </div>
        </div>
      )}


      {/* Plain-language state label + control */}
      <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-3">
        <div
          className="font-mono text-[10px] tracking-[0.32em] uppercase transition-colors duration-500"
          style={{ color: voice.enabled ? color.hue : "rgba(255,255,255,0.5)" }}
          aria-live="polite"
        >
          {stateLabel[state]}
        </div>
        <Button
          variant={voice.enabled ? "destructive" : "default"}
          size="lg"
          disabled={voice.connecting}
          onClick={() => {
            if (voice.enabled) voice.stop();
            else wake();
          }}
          className="font-mono tracking-[0.25em] uppercase rounded-full px-8 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#000000] disabled:opacity-100"
          aria-label={voice.enabled ? "Stop Zivon" : "Wake Zivon"}
        >
          {voice.connecting ? (
            <span className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
              Connecting
            </span>
          ) : voice.enabled ? (
            "Stop"
          ) : (
            "Wake Jarvis"
          )}
        </Button>
        <span className="font-mono text-[9px] tracking-[0.3em] text-white/30 select-none">
          SPACE toggle · ESC stop
        </span>
      </div>

      {showDev && (
        <DevPanel
          shape={shape}
          onChange={setShape}
          onClose={() => setShowDev(false)}
          serverVad={serverVad}
          onToggleServerVad={() => setServerVad((v) => !v)}
          currentState={state}
          onForceState={voice.forceState}
        />
      )}

      {/* Error UX */}
      {voice.error && (
        <div
          role="alert"
          className="absolute top-24 left-1/2 -translate-x-1/2 z-30 max-w-md w-[min(420px,calc(100%-2rem))] rounded-xl border border-red-400/30 bg-red-500/10 backdrop-blur-md px-4 py-3"
        >
          <div className="font-mono text-[10px] tracking-[0.3em] text-red-300/90 mb-1">
            {isMicDenied ? "MIC BLOCKED" : "CONNECTION ERROR"}
          </div>
          <div className="text-sm text-red-100/90 leading-snug">
            {isMicDenied
              ? "Click the lock icon in your browser bar and allow microphone access, then try again."
              : voice.error}
          </div>
          <button
            type="button"
            onClick={() => voice.start()}
            className="mt-2 font-mono text-[10px] tracking-[0.25em] uppercase text-red-200 hover:text-white transition-colors underline underline-offset-4"
          >
            Retry
          </button>
        </div>
      )}
    </main>
  );
}
