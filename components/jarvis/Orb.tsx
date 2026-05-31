"use client";
import dynamic from "next/dynamic";
import { DEFAULT_SHAPE } from "@/lib/shapes";

interface OrbProps {
  intensity?: number;
}

// Reuse the exact sphere used on `/`. CoreScene's canvas is sized to 100vw/100vh
// — we wrap it in an absolute-positioned container so it visually fills the
// cockpit center cell. Overflow on parent clips any spill.
const CoreScene = dynamic(
  () => import("@/components/three/CoreScene").then((m) => m.CoreScene),
  { ssr: false },
);

export function Orb({ intensity = 0 }: OrbProps) {
  // Map agent audio level (0..1) to CoreScene's `level` so the sphere reacts.
  // Use "neutral" state so it stays in the cyan/teal palette.
  return (
    <div className="absolute inset-0 overflow-hidden">
      <CoreScene state="neutral" level={intensity} shape={DEFAULT_SHAPE} dynamicFn={null} />
    </div>
  );
}
