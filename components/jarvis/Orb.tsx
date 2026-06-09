"use client";
import dynamic from "next/dynamic";
import { DEFAULT_SHAPE } from "@/lib/shapes";
import type { CoreState } from "@/lib/stateMachine";

interface OrbProps {
  intensity?: number;
  state?: CoreState;
}

const CoreScene = dynamic(
  () => import("@/components/three/CoreScene").then((m) => m.CoreScene),
  { ssr: false },
);

export function Orb({ intensity = 0, state = "neutral" }: OrbProps) {
  return (
    <div className="absolute inset-0 overflow-hidden">
      <CoreScene state={state} level={intensity} shape={DEFAULT_SHAPE} dynamicFn={null} />
    </div>
  );
}
