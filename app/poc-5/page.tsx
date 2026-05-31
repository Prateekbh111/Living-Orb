"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useReducedMotion } from "framer-motion";
import { useGeminiLive } from "@/hooks/useGeminiLive";
import { useMicLevel } from "@/hooks/useMicLevel";
import { stateColor, stateLabel, type CoreState } from "@/lib/stateMachine";
import { DEFAULT_SUN, type SunParams } from "@/components/three/SunScene";

const SunScene = dynamic(
  () => import("@/components/three/SunScene").then((m) => m.SunScene),
  { ssr: false },
);

// ───────────────────────────────────────────────────────────────────
// Zivon canon
// ───────────────────────────────────────────────────────────────────

interface Specialist {
  id: string;
  name: string;
  blurb: string;
  keywords: string[];
}

const SPECIALISTS: Specialist[] = [
  { id: "archon", name: "Archon", blurb: "Maps codebase, decomposes asks.", keywords: ["codebase", "architecture", "decompose", "plan", "break down"] },
  { id: "artisan", name: "Artisan", blurb: "Designs look and feel.", keywords: ["design", "look", "feel", "ui", "style", "brand", "palette"] },
  { id: "coding", name: "Coding", blurb: "Writes and ships code.", keywords: ["code", "build", "implement", "ship", "fix", "bug", "refactor"] },
  { id: "insight", name: "Insight", blurb: "Answers from your data.", keywords: ["data", "metric", "analytics", "number", "trend", "report", "query"] },
  { id: "prism", name: "Prism", blurb: "Estimates, early prototypes.", keywords: ["estimate", "scope", "effort", "spike", "rough", "prototype"] },
  { id: "forge", name: "Forge", blurb: "Builds, checks, debugs.", keywords: ["debug", "ci", "build", "test", "deploy", "pipeline"] },
  { id: "deck", name: "Deck", blurb: "Turns ideas into decks.", keywords: ["deck", "slides", "presentation", "pitch", "investor deck"] },
  { id: "prodmind", name: "ProdMind", blurb: "Plans, writes briefs.", keywords: ["prd", "brief", "product", "spec", "feature", "scope"] },
  { id: "prototype", name: "Prototype", blurb: "Sketches → clickable.", keywords: ["mockup", "wireframe", "clickable", "figma", "flow"] },
  { id: "sentinel", name: "Sentinel", blurb: "Tests before ship.", keywords: ["test", "qa", "regression", "verify", "check"] },
  { id: "strategist", name: "Strategist", blurb: "Strategy, GTM plans.", keywords: ["strategy", "gtm", "market", "launch", "positioning", "competitor"] },
];

interface Module {
  id: string;
  name: string;
  tagline: string;
  hue: number; // 0..1
  prefer: string[]; // specialist ids biased
}

const MODULES: Module[] = [
  { id: "envoy", name: "Envoy", tagline: "Operator at the front", hue: 0.08, prefer: ["prodmind", "prism"] },
  { id: "gtm", name: "GTM", tagline: "Ads · ASO · creative · influencers", hue: 0.95, prefer: ["strategist", "deck", "prodmind"] },
  { id: "hr", name: "HR", tagline: "Joining · payroll · growth", hue: 0.36, prefer: ["insight", "sentinel"] },
  { id: "finance", name: "Finance", tagline: "Ownership · options · rounds", hue: 0.55, prefer: ["insight", "strategist", "deck"] },
  { id: "vibecode", name: "vibeCode+", tagline: "Visual build → one-click ship", hue: 0.75, prefer: ["archon", "coding", "artisan", "prototype", "forge", "sentinel"] },
  { id: "push", name: "Push Analytics", tagline: "Notifications that move users", hue: 0.5, prefer: ["insight", "sentinel"] },
  { id: "mis", name: "Investor MIS", tagline: "Live board view", hue: 0.13, prefer: ["deck", "strategist", "insight"] },
];

const SUGGESTED_PROMPTS = [
  "Draft a PRD for a referral program.",
  "How did push retention shift last week?",
  "Run a fundraise scenario at 18-month runway.",
  "Spec a one-tap onboarding flow.",
  "Estimate effort for in-app messaging.",
];

function pickSpecialist(text: string, module: Module): Specialist {
  const lower = text.toLowerCase();
  // Score each specialist by keyword hit + module bias
  let best = SPECIALISTS[0];
  let bestScore = -Infinity;
  for (const s of SPECIALISTS) {
    let score = 0;
    for (const k of s.keywords) {
      if (lower.includes(k)) score += 3;
    }
    if (module.prefer.includes(s.id)) score += 1.2;
    score += Math.random() * 0.4; // tiebreak
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

// ───────────────────────────────────────────────────────────────────
// Page
// ───────────────────────────────────────────────────────────────────

export default function PocFive() {
  const voice = useGeminiLive();
  const mic = useMicLevel({ enabled: voice.enabled });
  const reduce = useReducedMotion();

  const state: CoreState = voice.enabled ? voice.state : "neutral";
  const rawLevel = state === "speaking" ? voice.ttsLevel : mic.level;
  const level = reduce ? 0 : rawLevel;
  const color = stateColor[state];

  const [moduleId, setModuleId] = useState("envoy");
  const activeModule = MODULES.find((m) => m.id === moduleId) ?? MODULES[0];

  const [routed, setRouted] = useState<Specialist | null>(null);

  // When the user finishes a turn (transcript appears), route to a specialist.
  useEffect(() => {
    if (state === "thinking" && voice.transcript) {
      setRouted(pickSpecialist(voice.transcript, activeModule));
    }
    if (state === "neutral" || !voice.enabled) {
      setRouted(null);
    }
  }, [state, voice.transcript, voice.enabled, activeModule]);

  // Sun params: tint by module + react to state via SunScene's internal state hue map.
  const sunParams: SunParams = useMemo(
    () => ({
      ...DEFAULT_SUN,
      radius: 0.92,
      groundHeight: -1.55,
      groundScale: 9.5,
      prominenceCount: 1400,
    }),
    [],
  );

  const wake = () => voice.start();
  const stop = () => voice.stop();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inField =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (inField) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (voice.enabled) stop();
        else wake();
      } else if (e.code === "Escape" && voice.enabled) {
        stop();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.enabled]);

  const isMicDenied =
    !!voice.error && /permission|denied|notallowed/i.test(voice.error);

  return (
    <main className="relative min-h-screen w-full overflow-hidden bg-[#02030a] text-white">
      {/* Sun backdrop */}
      <div className="fixed inset-0 w-screen h-screen">
        <SunScene state={state} level={level} params={sunParams} />
      </div>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-10 mix-blend-overlay opacity-35 [background:radial-gradient(ellipse_at_50%_42%,transparent_28%,#000_92%)]"
      />

      {/* Top brand */}
      <header className="absolute top-7 left-10 z-20 flex items-center gap-3 select-none">
        <span
          aria-hidden
          className="inline-block w-2 h-2 rounded-full transition-colors duration-500"
          style={{ background: color.hue, boxShadow: `0 0 14px ${color.hue}` }}
        />
        <div className="flex flex-col leading-tight">
          <span className="font-mono text-[10px] tracking-[0.45em] text-white/90">
            ZIVON · ENVOY
          </span>
          <span className="font-mono text-[9px] tracking-[0.3em] text-white/40">
            AI operating team · command center
          </span>
        </div>
      </header>

      {/* Top-right status */}
      <div className="absolute top-7 right-10 z-20 flex items-center gap-2">
        <span
          className="font-mono text-[10px] tracking-[0.3em] px-2.5 py-1 rounded-md border"
          style={{
            color: color.hue,
            borderColor: `${color.hue}55`,
            background: `${color.hue}10`,
          }}
        >
          {stateLabel[state]}
        </span>
        <span
          className="font-mono text-[10px] tracking-[0.3em] px-2.5 py-1 rounded-md border"
          style={{
            color: voice.enabled ? "#46e7ff" : "rgba(255,255,255,0.45)",
            borderColor: voice.enabled ? "#46e7ff55" : "rgba(255,255,255,0.12)",
            background: voice.enabled ? "#46e7ff11" : "rgba(255,255,255,0.03)",
          }}
        >
          {voice.enabled ? "MIC LIVE" : "MIC OFF"}
        </span>
      </div>

      {/* Specialist rail (right) */}
      <aside className="absolute top-1/2 right-6 -translate-y-1/2 z-20 hidden lg:flex flex-col gap-1.5 max-h-[70vh] overflow-auto pr-2">
        <div className="font-mono text-[9px] tracking-[0.3em] text-white/35 mb-1 pl-2">
          SPECIALISTS · 11
        </div>
        {SPECIALISTS.map((s) => {
          const isActive = routed?.id === s.id;
          return (
            <div
              key={s.id}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-md border transition-colors"
              style={{
                borderColor: isActive ? `${color.hue}aa` : "rgba(255,255,255,0.08)",
                background: isActive ? `${color.hue}1f` : "rgba(255,255,255,0.025)",
              }}
            >
              <span
                aria-hidden
                className="w-1.5 h-1.5 rounded-full"
                style={{
                  background: isActive ? color.hue : "rgba(255,255,255,0.18)",
                  boxShadow: isActive ? `0 0 8px ${color.hue}` : "none",
                }}
              />
              <span
                className="font-mono text-[10px] tracking-[0.25em]"
                style={{ color: isActive ? "#fff" : "rgba(255,255,255,0.6)" }}
              >
                {s.name.toUpperCase()}
              </span>
            </div>
          );
        })}
      </aside>

      {/* Center column */}
      <div className="relative z-20 flex flex-col items-center justify-end min-h-screen pt-[55vh] pb-44 px-6">
        {/* Routing chip */}
        {routed && (
          <div className="mb-6 flex items-center gap-2 select-none">
            <span className="font-mono text-[9px] tracking-[0.3em] text-white/45">
              ↳ LOOPING IN
            </span>
            <span
              className="font-mono text-[11px] tracking-[0.28em] px-3 py-1 rounded-full border"
              style={{
                color: color.hue,
                borderColor: `${color.hue}66`,
                background: `${color.hue}14`,
              }}
            >
              {routed.name.toUpperCase()}
            </span>
            <span className="font-mono text-[10px] text-white/50">
              · {routed.blurb}
            </span>
          </div>
        )}

        {/* Transcript area */}
        <div className="w-full max-w-2xl min-h-[120px] flex flex-col gap-4 mb-6 pointer-events-none">
          {voice.transcript ? (
            <div className="text-right">
              <div className="font-mono text-[10px] uppercase tracking-[0.32em] text-cyan-300/70 mb-1">
                YOU
              </div>
              <div className="text-base text-white/90 leading-snug">
                {voice.transcript}
              </div>
            </div>
          ) : voice.enabled && !voice.reply ? (
            <div className="text-right">
              <div className="font-mono text-[10px] uppercase tracking-[0.32em] text-white/35 mb-1">
                TRY
              </div>
              <div className="text-sm text-white/45 leading-snug italic">
                &ldquo;{SUGGESTED_PROMPTS[Math.floor(Date.now() / 7000) % SUGGESTED_PROMPTS.length]}&rdquo;
              </div>
            </div>
          ) : null}

          {voice.reply && (
            <div className="text-left">
              <div className="font-mono text-[10px] uppercase tracking-[0.32em] text-amber-300/80 mb-1">
                {routed ? routed.name.toUpperCase() : "ENVOY"}
              </div>
              <div className="text-base text-white/85 leading-snug">{voice.reply}</div>
            </div>
          )}
        </div>

        {/* CTA */}
        <button
          type="button"
          onClick={() => (voice.enabled ? stop() : wake())}
          className="font-mono text-[11px] tracking-[0.3em] uppercase px-9 py-3.5 rounded-full border transition-colors"
          style={{
            color: voice.enabled ? "#000" : color.hue,
            background: voice.enabled ? color.hue : `${color.hue}12`,
            borderColor: voice.enabled ? color.hue : `${color.hue}66`,
            boxShadow: voice.enabled ? `0 0 24px ${color.hue}55` : "none",
          }}
          aria-label={voice.enabled ? "Stop Envoy" : "Try Envoy"}
        >
          {voice.enabled ? "Stop" : "Try Envoy"}
        </button>
        <span className="mt-3 font-mono text-[9px] tracking-[0.3em] text-white/30 select-none">
          SPACE toggle · ESC stop
        </span>
      </div>

      {/* Module pills (bottom) */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex flex-wrap gap-2 justify-center px-4 max-w-3xl">
        {MODULES.map((m) => {
          const isActive = m.id === moduleId;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setModuleId(m.id)}
              className="group flex flex-col items-center px-3.5 py-1.5 rounded-lg border transition-colors"
              style={{
                borderColor: isActive ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.1)",
                background: isActive ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.02)",
              }}
              title={m.tagline}
            >
              <span
                className="font-mono text-[10px] tracking-[0.28em] uppercase"
                style={{ color: isActive ? "#fff" : "rgba(255,255,255,0.65)" }}
              >
                {m.name}
              </span>
              <span
                className="font-mono text-[8px] tracking-[0.22em] mt-0.5"
                style={{ color: isActive ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.3)" }}
              >
                {m.tagline}
              </span>
            </button>
          );
        })}
      </div>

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
              ? "Allow microphone access in your browser, then retry."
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
