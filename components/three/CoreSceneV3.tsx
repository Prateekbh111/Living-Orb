// components/three/CoreSceneV3.tsx
"use client";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import gsap from "gsap";
import { shapeV3, type V3State } from "@/lib/shapesV3";

const PARTICLE_COUNT = 9000;

const STATE_HUE: Record<V3State, number> = {
  neutral: 0.48,
  listening: 0.52,
  thinking: 0.72,
  speaking: 0.10,
};

interface SwarmProps {
  state: V3State;
  level: number;
}

function Swarm({ state, level }: SwarmProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const morph = useRef({ t: 1 });
  const hue = useRef({ v: STATE_HUE[state] });
  const scalePulse = useRef({ v: 1 });
  const prevStateRef = useRef<V3State>(state);
  const prevStateForFrame = useRef<V3State>(state);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const prev = useMemo(() => ({ x: 0, y: 0, z: 0 }), []);
  const next = useMemo(() => ({ x: 0, y: 0, z: 0 }), []);

  const positions = useMemo(() => new Float32Array(PARTICLE_COUNT * 3), []);

  const smoothLevel = useRef({ v: 0 });

  useEffect(() => {
    const prevState = prevStateRef.current;
    if (prevState === state) return;
    prevStateForFrame.current = prevState;
    prevStateRef.current = state;

    morph.current.t = 0;
    gsap.to(morph.current, { t: 1, duration: 0.7, ease: "power2.inOut" });
    gsap.to(hue.current, {
      v: STATE_HUE[state],
      duration: 0.7,
      ease: "power2.inOut",
    });
    gsap.fromTo(
      scalePulse.current,
      { v: 1 },
      {
        v: 1.08,
        duration: 0.08,
        ease: "power2.out",
        onComplete: () => {
          gsap.to(scalePulse.current, { v: 1, duration: 0.22, ease: "power2.out" });
        },
      },
    );
  }, [state]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const time = clock.elapsedTime;
    const t = morph.current.t;
    const fromState = prevStateForFrame.current;
    const toState = state;
    const sc = scalePulse.current.v;

    smoothLevel.current.v += (level - smoothLevel.current.v) * 0.2;
    const lvl = smoothLevel.current.v;

    let posScale = 1;
    if (toState === "speaking") posScale = 1 + lvl * 0.18;
    else if (toState === "listening") posScale = 1 + lvl * 0.08;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      shapeV3(prev, fromState, i, PARTICLE_COUNT, time);
      shapeV3(next, toState, i, PARTICLE_COUNT, time);

      const e = t * t * (3 - 2 * t);
      const tx = (prev.x + (next.x - prev.x) * e) * posScale;
      const ty = (prev.y + (next.y - prev.y) * e) * posScale;
      const tz = (prev.z + (next.z - prev.z) * e) * posScale;

      const idx = i * 3;
      positions[idx]     += (tx - positions[idx])     * 0.18;
      positions[idx + 1] += (ty - positions[idx + 1]) * 0.18;
      positions[idx + 2] += (tz - positions[idx + 2]) * 0.18;

      dummy.position.set(
        positions[idx] * sc,
        positions[idx + 1] * sc,
        positions[idx + 2] * sc,
      );
      dummy.scale.setScalar(1);
      dummy.rotation.set(time * 0.3 + i * 0.013, time * 0.21, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const lightness = 0.45 + 0.15 * Math.sin(time * 2 + i) + lvl * 0.08;
      color.setHSL(hue.current.v, 0.75, Math.max(0.15, Math.min(0.95, lightness)));
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, PARTICLE_COUNT]}
      frustumCulled={false}
    >
      <tetrahedronGeometry args={[0.012, 0]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

interface CoreSceneV3Props {
  state: V3State;
  level: number;
}

export function CoreSceneV3({ state, level }: CoreSceneV3Props) {
  return (
    <Canvas
      camera={{ position: [0, 0, 4.5], fov: 38 }}
      dpr={[1, 1.5]}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.1,
      }}
      style={{ width: "100%", height: "100%", display: "block" }}
    >
      <color attach="background" args={["#03060c"]} />
      <Suspense fallback={null}>
        <Swarm state={state} level={level} />
      </Suspense>
    </Canvas>
  );
}
