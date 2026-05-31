"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useReducedMotion } from "framer-motion";
import { useMicLevel } from "@/hooks/useMicLevel";
import { useWebcam } from "@/hooks/useWebcam";
import { stateColor, stateLabel, type CoreState } from "@/lib/stateMachine";
import { DEFAULT_PORTRAIT, type PortraitParams } from "@/components/three/PortraitScene";

const PortraitScene = dynamic(
  () => import("@/components/three/PortraitScene").then((m) => m.PortraitScene),
  { ssr: false },
);

const STATES: CoreState[] = ["neutral", "listening", "thinking", "speaking"];

export default function PocFour() {
  const [state, setState] = useState<CoreState>("listening");
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const mic = useMicLevel({ enabled: micOn });
  const cam = useWebcam({ enabled: camOn, width: 192, height: 108, mirror: true });
  const reduce = useReducedMotion();
  const level = reduce ? 0 : mic.level;
  const color = stateColor[state];

  const [params, setParams] = useState<PortraitParams>(DEFAULT_PORTRAIT);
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
      else if (e.key.toLowerCase() === "c") setCamOn((v) => !v);
      else if (e.key.toLowerCase() === "p") setShowPanel((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <main className="relative h-screen w-full overflow-hidden bg-[#02030a]">
      <div className="fixed inset-0 w-screen h-screen">
        <PortraitScene state={state} level={level} cam={cam} params={params} />
      </div>

      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 mix-blend-overlay opacity-30 [background:radial-gradient(ellipse_at_center,transparent_45%,#000_100%)]"
      />

      <header className="absolute top-6 left-8 z-20 flex items-center gap-3 select-none">
        <span
          aria-hidden
          className="inline-block w-2 h-2 rounded-full transition-colors duration-500"
          style={{ background: color.hue, boxShadow: `0 0 12px ${color.hue}` }}
        />
        <div className="flex flex-col leading-tight">
          <span className="font-mono text-[10px] tracking-[0.4em] text-white/75">
            ZIVON · POC 4
          </span>
          <span className="font-mono text-[9px] tracking-[0.28em] text-white/35">
            Self-portrait · webcam particles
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
            color: camOn ? "#46e7ff" : "rgba(255,255,255,0.45)",
            borderColor: camOn ? "#46e7ff55" : "rgba(255,255,255,0.12)",
            background: camOn ? "#46e7ff11" : "rgba(255,255,255,0.03)",
          }}
        >
          {camOn ? "CAM LIVE" : "CAM OFF"}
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

      {!camOn && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 text-center">
          <div className="font-mono text-[10px] tracking-[0.35em] text-white/60 mb-3">
            CAMERA OFF
          </div>
          <button
            type="button"
            onClick={() => setCamOn(true)}
            className="font-mono text-[11px] tracking-[0.3em] uppercase px-6 py-3 rounded-full border border-cyan-300/40 bg-cyan-300/10 text-cyan-100 hover:bg-cyan-300/20"
          >
            start camera
          </button>
          <div className="mt-3 font-mono text-[9px] tracking-[0.3em] text-white/30">
            Browser will ask permission
          </div>
        </div>
      )}

      {cam.error && (
        <div
          role="alert"
          className="absolute top-24 left-1/2 -translate-x-1/2 z-30 max-w-md w-[min(420px,calc(100%-2rem))] rounded-xl border border-red-400/30 bg-red-500/10 backdrop-blur-md px-4 py-3"
        >
          <div className="font-mono text-[10px] tracking-[0.3em] text-red-300/90 mb-1">
            CAMERA ERROR
          </div>
          <div className="text-sm text-red-100/90 leading-snug">{cam.error}</div>
        </div>
      )}

      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex gap-2 flex-wrap justify-center">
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
          onClick={() => setCamOn((v) => !v)}
          className="ml-3 font-mono text-[10px] tracking-[0.25em] uppercase px-4 py-2 rounded-full border border-white/15 text-white/70 hover:bg-white/5"
        >
          {camOn ? "cam stop" : "cam start"}
        </button>
        <button
          type="button"
          onClick={() => setMicOn((v) => !v)}
          className="font-mono text-[10px] tracking-[0.25em] uppercase px-4 py-2 rounded-full border border-white/15 text-white/70 hover:bg-white/5"
        >
          {micOn ? "mic stop" : "mic start"}
        </button>
      </div>

      <span className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 font-mono text-[9px] tracking-[0.3em] text-white/30 select-none">
        1-4 state · C cam · M mic · P panel
      </span>

      {showPanel && (
        <div className="absolute top-20 right-8 z-30 w-64 rounded-xl border border-white/10 bg-[#070d18ee] backdrop-blur-xl p-4 font-mono text-[10px] text-white/85 shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
          <div className="flex items-center justify-between mb-3">
            <span className="tracking-[0.3em] text-white/55">PORTRAIT PARAMS</span>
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
              label="stride"
              value={params.gridStride}
              min={1}
              max={6}
              step={1}
              onChange={(v) => setParams((p) => ({ ...p, gridStride: v }))}
            />
            <Slider
              label="particleSize"
              value={params.particleSize}
              min={0.005}
              max={0.05}
              step={0.001}
              onChange={(v) => setParams((p) => ({ ...p, particleSize: v }))}
            />
            <Slider
              label="depth"
              value={params.depth}
              min={0}
              max={2.5}
              step={0.02}
              onChange={(v) => setParams((p) => ({ ...p, depth: v }))}
            />
            <Slider
              label="threshold"
              value={params.threshold}
              min={0}
              max={0.6}
              step={0.005}
              onChange={(v) => setParams((p) => ({ ...p, threshold: v }))}
            />
            <Slider
              label="gain"
              value={params.brightnessGain}
              min={0.4}
              max={3}
              step={0.02}
              onChange={(v) => setParams((p) => ({ ...p, brightnessGain: v }))}
            />
            <Slider
              label="spread"
              value={params.spread}
              min={2}
              max={8}
              step={0.05}
              onChange={(v) => setParams((p) => ({ ...p, spread: v }))}
            />
            <Slider
              label="jitter"
              value={params.jitter}
              min={0}
              max={1.5}
              step={0.02}
              onChange={(v) => setParams((p) => ({ ...p, jitter: v }))}
            />
            <Slider
              label="drift"
              value={params.driftAmp}
              min={0}
              max={0.1}
              step={0.002}
              onChange={(v) => setParams((p) => ({ ...p, driftAmp: v }))}
            />
            <Slider
              label="edgeBoost"
              value={params.edgeBoost}
              min={0}
              max={2}
              step={0.02}
              onChange={(v) => setParams((p) => ({ ...p, edgeBoost: v }))}
            />
            <label className="flex items-center justify-between pt-1">
              <span className="text-white/55">monochrome</span>
              <input
                type="checkbox"
                checked={params.monochrome}
                onChange={(e) =>
                  setParams((p) => ({ ...p, monochrome: e.target.checked }))
                }
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => setParams(DEFAULT_PORTRAIT)}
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
        className="w-full accent-cyan-300"
      />
    </label>
  );
}
