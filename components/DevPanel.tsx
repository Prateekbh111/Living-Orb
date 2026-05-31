"use client";
import {
  SHAPE_KINDS,
  PARTICLE_KINDS,
  DEFAULT_SHAPE,
  type ShapeParams,
  type ShapeKind,
  type ParticleKind,
} from "@/lib/shapes";

import type { CoreState } from "@/lib/stateMachine";

interface DevPanelProps {
  shape: ShapeParams;
  onChange: (next: ShapeParams) => void;
  onClose: () => void;
  serverVad: boolean;
  onToggleServerVad: () => void;
  currentState: CoreState;
  onForceState: (s: CoreState) => void;
}

type NumKey =
  | "scale"
  | "activity"
  | "complexity"
  | "separation"
  | "particleSize"
  | "particleSpin"
  | "particleBrightness";

const SHAPE_FIELDS: Array<{
  key: NumKey;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: "scale", label: "SCALE", min: 0.3, max: 3.0, step: 0.05 },
  { key: "activity", label: "ACTIVITY", min: 0, max: 8.0, step: 0.1 },
  { key: "complexity", label: "COMPLEXITY", min: 0, max: 30, step: 0.5 },
  { key: "separation", label: "SEPARATION", min: 0, max: 1.5, step: 0.02 },
];

const PARTICLE_FIELDS: Array<{
  key: NumKey;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: "particleSize", label: "SIZE", min: 0.001, max: 0.06, step: 0.001 },
  { key: "particleSpin", label: "SPIN", min: 0, max: 4, step: 0.05 },
  { key: "particleBrightness", label: "BRIGHTNESS", min: 0.2, max: 2.5, step: 0.05 },
];

export function DevPanel({
  shape,
  onChange,
  onClose,
  serverVad,
  onToggleServerVad,
  currentState,
  onForceState,
}: DevPanelProps) {
  return (
    <div
      role="dialog"
      aria-label="Dev settings"
      className="absolute top-20 right-6 z-40 w-80 max-h-[85vh] overflow-y-auto rounded-xl border border-white/10 bg-[#070d18ee] backdrop-blur-xl p-4 shadow-[0_20px_60px_rgba(0,0,0,0.5)] font-mono"
    >
      <div className="flex items-center justify-between mb-3">
        <div className="text-[10px] tracking-[0.32em] text-cyan-200/80">
          DEV · SHAPE
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-white/50 hover:text-white text-sm leading-none -m-1 p-1"
          aria-label="Close dev panel"
        >
          ✕
        </button>
      </div>

      <div className="mb-3">
        <div className="text-[9px] tracking-[0.28em] text-white/45 mb-1.5">
          KIND
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {SHAPE_KINDS.map((k) => (
            <button
              type="button"
              key={k}
              onClick={() => onChange({ ...shape, kind: k as ShapeKind })}
              className={
                "text-[10px] tracking-[0.15em] uppercase rounded-md border px-2 py-1.5 transition-colors " +
                (shape.kind === k
                  ? "border-cyan-300/60 bg-cyan-300/10 text-cyan-100"
                  : "border-white/10 bg-white/[0.03] text-white/65 hover:text-white hover:border-white/25")
              }
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        {SHAPE_FIELDS.map((f) => (
          <label key={f.key} className="block">
            <div className="flex items-center justify-between text-[9px] tracking-[0.28em] text-white/55 mb-1">
              <span>{f.label}</span>
              <span className="text-white/80 tabular-nums">
                {shape[f.key].toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={f.min}
              max={f.max}
              step={f.step}
              value={shape[f.key]}
              onChange={(e) =>
                onChange({ ...shape, [f.key]: parseFloat(e.target.value) })
              }
              className="w-full accent-cyan-300"
            />
          </label>
        ))}
      </div>

      <div className="mt-4 mb-3">
        <div className="text-[10px] tracking-[0.32em] text-cyan-200/80 mb-2">
          PARTICLE
        </div>
        <div className="text-[9px] tracking-[0.28em] text-white/45 mb-1.5">
          GEOMETRY
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {PARTICLE_KINDS.map((k) => (
            <button
              type="button"
              key={k}
              onClick={() => onChange({ ...shape, particleKind: k as ParticleKind })}
              className={
                "text-[10px] tracking-[0.15em] uppercase rounded-md border px-2 py-1.5 transition-colors " +
                (shape.particleKind === k
                  ? "border-cyan-300/60 bg-cyan-300/10 text-cyan-100"
                  : "border-white/10 bg-white/[0.03] text-white/65 hover:text-white hover:border-white/25")
              }
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        {PARTICLE_FIELDS.map((f) => (
          <label key={f.key} className="block">
            <div className="flex items-center justify-between text-[9px] tracking-[0.28em] text-white/55 mb-1">
              <span>{f.label}</span>
              <span className="text-white/80 tabular-nums">
                {f.key === "particleSize"
                  ? shape[f.key].toFixed(3)
                  : shape[f.key].toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={f.min}
              max={f.max}
              step={f.step}
              value={shape[f.key]}
              onChange={(e) =>
                onChange({ ...shape, [f.key]: parseFloat(e.target.value) })
              }
              className="w-full accent-cyan-300"
            />
          </label>
        ))}
      </div>

      {/* COUNT + HUE controls */}
      <div className="mt-4 pt-3 border-t border-white/8">
        <div className="text-[10px] tracking-[0.32em] text-cyan-200/80 mb-2">
          RENDER
        </div>

        <label className="block mb-3">
          <div className="flex items-center justify-between text-[9px] tracking-[0.28em] text-white/55 mb-1">
            <span>PARTICLES</span>
            <span className="text-white/80 tabular-nums">{shape.count}</span>
          </div>
          <input
            type="range"
            min={500}
            max={20000}
            step={100}
            value={shape.count}
            onChange={(e) =>
              onChange({ ...shape, count: parseInt(e.target.value, 10) })
            }
            className="w-full accent-cyan-300"
          />
        </label>

        <button
          type="button"
          onClick={() => onChange({ ...shape, hueLock: !shape.hueLock })}
          className={
            "w-full text-[10px] tracking-[0.2em] uppercase rounded-md border px-2 py-1.5 transition-colors mb-2 " +
            (shape.hueLock
              ? "border-cyan-300/60 bg-cyan-300/10 text-cyan-100"
              : "border-white/10 bg-white/[0.03] text-white/65 hover:text-white hover:border-white/25")
          }
        >
          {shape.hueLock ? "● HUE LOCKED" : "○ HUE FOLLOWS STATE"}
        </button>

        {shape.hueLock && (
          <label className="block">
            <div className="flex items-center justify-between text-[9px] tracking-[0.28em] text-white/55 mb-1">
              <span>HUE</span>
              <span
                className="tabular-nums px-1.5 py-0.5 rounded"
                style={{
                  background: `hsl(${shape.hueOverride * 360} 70% 50%)`,
                  color: "#000",
                }}
              >
                {shape.hueOverride.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={shape.hueOverride}
              onChange={(e) =>
                onChange({ ...shape, hueOverride: parseFloat(e.target.value) })
              }
              className="w-full accent-cyan-300"
            />
          </label>
        )}
      </div>

      {/* VAD + state force */}
      <div className="mt-4 pt-3 border-t border-white/8">
        <div className="text-[10px] tracking-[0.32em] text-cyan-200/80 mb-2">
          VOICE
        </div>
        <button
          type="button"
          onClick={onToggleServerVad}
          className={
            "w-full text-[10px] tracking-[0.2em] uppercase rounded-md border px-2 py-1.5 transition-colors mb-3 " +
            (serverVad
              ? "border-cyan-300/60 bg-cyan-300/10 text-cyan-100"
              : "border-amber-300/60 bg-amber-300/10 text-amber-100")
          }
          title="Reconnect to apply"
        >
          {serverVad ? "● SERVER VAD (auto)" : "● LOCAL VAD (manual)"}
        </button>
        <div className="text-[9px] tracking-[0.28em] text-white/45 mb-1.5">
          FORCE STATE
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {(["neutral", "listening", "thinking", "speaking"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onForceState(s)}
              className={
                "text-[10px] tracking-[0.15em] uppercase rounded-md border px-2 py-1.5 transition-colors " +
                (currentState === s
                  ? "border-cyan-300/60 bg-cyan-300/10 text-cyan-100"
                  : "border-white/10 bg-white/[0.03] text-white/65 hover:text-white hover:border-white/25")
              }
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 pt-3 border-t border-white/8 flex items-center justify-between text-[9px] tracking-[0.25em] text-white/40">
        <span>
          Press <span className="text-white/70">`</span> to toggle
        </span>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_SHAPE)}
          className="text-white/55 hover:text-white tracking-[0.2em] uppercase"
        >
          reset
        </button>
      </div>
    </div>
  );
}
