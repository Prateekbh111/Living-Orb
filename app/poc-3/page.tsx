"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useReducedMotion } from "framer-motion";
import { useMicLevel } from "@/hooks/useMicLevel";
import { stateColor, stateLabel, type CoreState } from "@/lib/stateMachine";
import { DEFAULT_SUN, type SunParams } from "@/components/three/SunScene";

const SunScene = dynamic(
  () => import("@/components/three/SunScene").then((m) => m.SunScene),
  { ssr: false },
);

const STATES: CoreState[] = ["neutral", "listening", "thinking", "speaking"];

export default function PocThree() {
  const [state, setState] = useState<CoreState>("neutral");
  const [micOn, setMicOn] = useState(false);
  const mic = useMicLevel({ enabled: micOn });
  const reduce = useReducedMotion();
  const level = reduce ? 0 : mic.level;
  const color = stateColor[state];

  const [params, setParams] = useState<SunParams>(DEFAULT_SUN);
  const [showPanel, setShowPanel] = useState(true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inField =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (inField) return;
      if (e.code === "Digit1") setState("neutral");
      else if (e.code === "Digit2") setState("listening");
      else if (e.code === "Digit3") setState("thinking");
      else if (e.code === "Digit4") setState("speaking");
      else if (e.key.toLowerCase() === "m") setMicOn((v) => !v);
      else if (e.key.toLowerCase() === "p") setShowPanel((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <main className="relative h-screen w-full overflow-hidden bg-[#02030a]">
      <div className="fixed inset-0 w-screen h-screen">
        <SunScene state={state} level={level} params={params} />
      </div>

      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 mix-blend-overlay opacity-30 [background:radial-gradient(ellipse_at_center,transparent_40%,#000_100%)]"
      />

      <header className="absolute top-6 left-8 z-20 flex items-center gap-3 select-none">
        <span
          aria-hidden
          className="inline-block w-2 h-2 rounded-full transition-colors duration-500"
          style={{ background: color.hue, boxShadow: `0 0 12px ${color.hue}` }}
        />
        <div className="flex flex-col leading-tight">
          <span className="font-mono text-[10px] tracking-[0.4em] text-white/75">
            ZIVON · POC 3
          </span>
          <span className="font-mono text-[9px] tracking-[0.28em] text-white/35">
            Sun · radiant cast-light pool
          </span>
        </div>
      </header>

      <div className="absolute top-6 right-8 z-20 flex items-center gap-3 select-none">
        <span
          className="font-mono text-[10px] tracking-[0.3em] px-2.5 py-1 rounded-md border"
          style={{
            color: color.hue,
            borderColor: `${color.hue}55`,
            background: `${color.hue}11`,
          }}
        >
          {stateLabel[state]}
        </span>
        <span
          className="font-mono text-[10px] tracking-[0.25em] px-2.5 py-1 rounded-md border"
          style={{
            color: micOn ? "#46e7ff" : "rgba(255,255,255,0.45)",
            borderColor: micOn ? "#46e7ff55" : "rgba(255,255,255,0.12)",
            background: micOn ? "#46e7ff11" : "rgba(255,255,255,0.03)",
          }}
        >
          {micOn ? "MIC LIVE" : "MIC OFF"}
        </span>
      </div>

      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex gap-2">
        {STATES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setState(s)}
            className="font-mono text-[10px] tracking-[0.25em] uppercase px-4 py-2 rounded-full border transition-colors"
            style={{
              color: state === s ? "#000" : stateColor[s].hue,
              background: state === s ? stateColor[s].hue : "rgba(255,255,255,0.03)",
              borderColor: state === s ? stateColor[s].hue : `${stateColor[s].hue}55`,
            }}
          >
            {s}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setMicOn((v) => !v)}
          className="ml-3 font-mono text-[10px] tracking-[0.25em] uppercase px-4 py-2 rounded-full border border-white/15 text-white/70 hover:bg-white/5"
        >
          {micOn ? "mic stop" : "mic start"}
        </button>
      </div>

      <span className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 font-mono text-[9px] tracking-[0.3em] text-white/30 select-none">
        1-4 state · M mic · P panel
      </span>

      {showPanel && (
        <div className="absolute top-20 right-8 z-30 w-64 rounded-xl border border-white/10 bg-[#070d18ee] backdrop-blur-xl p-4 font-mono text-[10px] text-white/85 shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
          <div className="flex items-center justify-between mb-3">
            <span className="tracking-[0.3em] text-white/55">SUN PARAMS</span>
            <button
              type="button"
              onClick={() => setShowPanel(false)}
              className="text-white/45 hover:text-white/85"
              aria-label="Hide panel"
            >
              ✕
            </button>
          </div>
          <div className="space-y-2.5">
            <Slider
              label="surface"
              value={params.surfaceCount}
              min={5000}
              max={40000}
              step={1000}
              onChange={(v) => setParams((p) => ({ ...p, surfaceCount: v }))}
            />
            <Slider
              label="prominence"
              value={params.prominenceCount}
              min={0}
              max={4000}
              step={100}
              onChange={(v) => setParams((p) => ({ ...p, prominenceCount: v }))}
            />
            <Slider
              label="radius"
              value={params.radius}
              min={0.3}
              max={2}
              step={0.01}
              onChange={(v) => setParams((p) => ({ ...p, radius: v }))}
            />
            <Slider
              label="granulation"
              value={params.granulationAmp}
              min={0}
              max={0.25}
              step={0.005}
              onChange={(v) => setParams((p) => ({ ...p, granulationAmp: v }))}
            />
            <Slider
              label="flareHeight"
              value={params.prominenceHeight}
              min={0}
              max={2}
              step={0.02}
              onChange={(v) => setParams((p) => ({ ...p, prominenceHeight: v }))}
            />
            <Slider
              label="particleSize"
              value={params.particleSize}
              min={0.003}
              max={0.03}
              step={0.001}
              onChange={(v) => setParams((p) => ({ ...p, particleSize: v }))}
            />
            <Slider
              label="groundY"
              value={params.groundHeight}
              min={-3.5}
              max={-0.8}
              step={0.05}
              onChange={(v) => setParams((p) => ({ ...p, groundHeight: v }))}
            />
            <Slider
              label="groundScale"
              value={params.groundScale}
              min={3}
              max={20}
              step={0.5}
              onChange={(v) => setParams((p) => ({ ...p, groundScale: v }))}
            />
          </div>
          <button
            type="button"
            onClick={() => setParams(DEFAULT_SUN)}
            className="mt-3 w-full text-[10px] tracking-[0.25em] uppercase border border-white/15 rounded-md py-1.5 text-white/65 hover:text-white hover:bg-white/5"
          >
            reset
          </button>
        </div>
      )}
    </main>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  const digits = step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0;
  return (
    <label className="block">
      <span className="flex justify-between text-white/55 mb-1">
        <span>{label}</span>
        <span className="text-white/85">{value.toFixed(digits)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-amber-300"
      />
    </label>
  );
}
