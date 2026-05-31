"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  EffectComposer,
  Bloom,
  ChromaticAberration,
  Noise,
  Vignette,
  ToneMapping,
} from "@react-three/postprocessing";
import { BlendFunction, KernelSize } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { CoreState } from "@/lib/stateMachine";
import { shapePoint, type ShapeParams, DEFAULT_SHAPE } from "@/lib/shapes";
import type { ParticleFn } from "@/lib/compileShader";

gsap.registerPlugin(useGSAP);

// Primary hue per state (HSL hue in 0..1). Drives swarm color.
// Hue in 0..1 (HSL). Cyan #46e7ff = 187° ≈ 0.52. Matches the HUD card
// border/accent so the orb and cards read as one palette.
// Distinct hue per state so each reads at a glance.
// neutral=teal-cyan, listening=cyan, thinking=violet, speaking=amber.
const stateHue: Record<CoreState, number> = {
  neutral: 0.48,
  listening: 0.52,
  thinking: 0.72,
  speaking: 0.10,
};

interface VoiceSwarmProps {
  state: CoreState;
  level: number;
  shape: ShapeParams;
  count?: number;
  dynamicFn?: ParticleFn | null;
}

function VoiceSwarm({ state, level, shape, count: countProp, dynamicFn }: VoiceSwarmProps) {
  // Particle count comes from shape.count (clamped 200..20000). Fallback prop kept for callers.
  const count = Math.max(200, Math.min(20000, Math.round(shape.count ?? countProp ?? 9000)));
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const fitRef = useRef({ cx: 0, cy: 0, cz: 0, scale: 1 });

  // Scratch objects — allocated ONCE, mutated each frame. Zero GC inside loop.
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pColor = useMemo(() => new THREE.Color(), []);
  const target = useMemo(() => new THREE.Vector3(), []);
  const shapeOut = useMemo(() => ({ x: 0, y: 0, z: 0 }), []);
  // Per-particle position buffer for lerp smoothing
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i += 3) {
      arr[i] = (Math.random() - 0.5) * 3;
      arr[i + 1] = (Math.random() - 0.5) * 3;
      arr[i + 2] = (Math.random() - 0.5) * 3;
    }
    return arr;
  }, [count]);

  // gsap-tweened proxies
  const hue = useRef({ v: stateHue.neutral });
  const activityMul = useRef({ v: 1.0 });
  const expand = useRef({ v: 1.0 });
  const smoothedLevel = useRef({ v: 0 });
  const quickLevel = useRef<ReturnType<typeof gsap.quickTo> | null>(null);

  useGSAP(() => {
    quickLevel.current = gsap.quickTo(smoothedLevel.current, "v", {
      duration: 0.22,
      ease: "power2.out",
    });
  });

  useEffect(() => {
    quickLevel.current?.(level);
  }, [level]);

  // When shader swaps, sample particles to compute center + scale so it fits.
  useEffect(() => {
    if (!dynamicFn) {
      fitRef.current = { cx: 0, cy: 0, cz: 0, scale: 1 };
      return;
    }
    const samples = 256;
    const tmp = new THREE.Vector3();
    const tmpC = new THREE.Color();
    const noopN = () => 0;
    const noopV = () => {};
    const xs: number[] = [], ys: number[] = [], zs: number[] = [];
    for (let k = 0; k < samples; k++) {
      const i = Math.floor((k / samples) * count);
      tmp.set(0, 0, 0);
      try {
        dynamicFn(i, count, tmp, tmpC, 0, THREE, noopN, noopV, noopV);
      } catch { continue; }
      if (Number.isFinite(tmp.x) && Number.isFinite(tmp.y) && Number.isFinite(tmp.z)) {
        xs.push(tmp.x); ys.push(tmp.y); zs.push(tmp.z);
      }
    }
    if (xs.length === 0) return;
    const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
    const cz = zs.reduce((a, b) => a + b, 0) / zs.length;
    let maxR = 0;
    for (let k = 0; k < xs.length; k++) {
      const dx = xs[k] - cx, dy = ys[k] - cy, dz = zs[k] - cz;
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (r > maxR) maxR = r;
    }
    const TARGET_RADIUS = 1.1;
    const scale = maxR > 0.001 ? TARGET_RADIUS / maxR : 1;
    fitRef.current = { cx, cy, cz, scale };
    console.log("[shader] fit:", fitRef.current, "samples:", xs.length);
  }, [dynamicFn, count]);

  useEffect(() => {
    // hue eases across color wheel. When hueLock is enabled, lock to override
    // regardless of state.
    const hueTarget = shape.hueLock ? shape.hueOverride : stateHue[state];
    gsap.to(hue.current, {
      v: hueTarget,
      duration: 1.1,
      ease: "power2.inOut",
    });
    // activity multiplier — assistant "wakes up"
    const aTgt =
      state === "thinking" ? 2.6 : state === "listening" ? 1.3 : state === "speaking" ? 1.3 : 0.0;
    gsap.to(activityMul.current, { v: aTgt, duration: 0.9, ease: "power2.out" });
    // gentle expand pulse on state enter — "breath" + "wake punch"
    gsap.fromTo(
      expand.current,
      { v: 1.12 },
      { v: 1.0, duration: 1.3, ease: "elastic.out(1, 0.55)" },
    );
  }, [state, shape.hueLock, shape.hueOverride]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const time = clock.elapsedTime;
    const lvl = smoothedLevel.current.v;
    const huev = hue.current.v;
    const actMul = activityMul.current.v;
    const act = shape.activity * actMul * (1 + lvl * 1.4);
    const scl = shape.scale * expand.current.v * (1 + lvl * 0.18);
    const sep = shape.separation;
    // Speaking: oscillate complexity 11↔28 fast (triangle wave both directions)
    // to simulate vocal modulation. Other states use shape's baseline complexity.
    let cx = shape.complexity;
    if (state === "speaking") {
      const period = 0.35; // seconds for one 11→28→11 sweep — very fast
      const phase = (time % period) / period; // 0..1
      const tri = phase < 0.5 ? phase * 2 : 2 - phase * 2; // 0→1→0
      cx = 11 + tri * (28 - 11);
    }
    const lvlBoost = lvl;
    // Gate ambient motion (jiggle + wave) by state activity so neutral truly freezes.
    const motionGate = Math.min(1, actMul);

    const noopN = () => 0;
    const noopV = () => {};

    for (let i = 0; i < count; i++) {
      const p = i / count;
      if (dynamicFn) {
        // Default color in case LLM forgot to set it.
        pColor.setHSL((i / count + time * 0.05) % 1, 0.7, 0.5);
        target.set(0, 0, 0);
        try {
          dynamicFn(i, count, target, pColor, time, THREE, noopN, noopV, noopV);
        } catch (e) {
          if (i === 0) console.warn("[shader runtime]", e);
          target.set(0, 0, 0);
        }
        if (!Number.isFinite(target.x) || !Number.isFinite(target.y) || !Number.isFinite(target.z)) {
          target.set(0, 0, 0);
        }
        const ft = fitRef.current;
        target.x = (target.x - ft.cx) * ft.scale * scl;
        target.y = (target.y - ft.cy) * ft.scale * scl;
        target.z = (target.z - ft.cz) * ft.scale * scl;
        // Reuse existing styling: jiggle + level boost.
        const jiggleD = 0.012 * (1.0 + lvlBoost * 2.5);
        target.x += Math.sin(time * 5.0 + i) * jiggleD;
        target.y += Math.cos(time * 6.2 + i * 2.0) * jiggleD;
        target.z += Math.sin(time * 4.1 - i) * jiggleD;
        // Brightness multiplier on shader color.
        const hsl = { h: 0, s: 0, l: 0 };
        pColor.getHSL(hsl);
        let lD = hsl.l * shape.particleBrightness;
        if (lD < 0) lD = 0;
        else if (lD > 1) lD = 1;
        pColor.setHSL(hsl.h, hsl.s, lD);
        const idx = i * 3;
        positions[idx] += (target.x - positions[idx]) * 0.12;
        positions[idx + 1] += (target.y - positions[idx + 1]) * 0.12;
        positions[idx + 2] += (target.z - positions[idx + 2]) * 0.12;
        dummy.position.set(positions[idx], positions[idx + 1], positions[idx + 2]);
        dummy.scale.setScalar(1);
        const rotD = time * shape.particleSpin + i * 0.013;
        dummy.rotation.set(rotD, rotD * 0.7, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, pColor);
        continue;
      }
      shapePoint(shapeOut, shape.kind, i, count, time, cx);
      let x = shapeOut.x * scl;
      let y = shapeOut.y * scl;
      let z = shapeOut.z * scl;

      // hemisphere gap
      x += (x >= 0 ? 1 : -1) * sep;

      // 1 in 60 → long-range "axon tract" projected toward center
      const isTract = i % 60 === 0 ? 1.0 : 0.0;
      x *= 1.0 - 0.85 * isTract;
      y *= 1.0 - 0.2 * isTract;
      z *= 1.0 - 0.5 * isTract;

      // pseudo-random firing per neuron
      const neuronOffset = Math.sin(i * 12.9898 + i * 78.233) * 43758.5453;
      const firingPhase = neuronOffset + time * act;
      const sinF = Math.sin(firingPhase);
      const spike = sinF > 0 ? Math.pow(sinF, 40) : 0;

      // travelling wave on vertical axis (gated by state activity)
      const wave = (Math.sin(y * 1.8 - time * 1.8) + 1.0) * 0.5 * motionGate;

      // micro jiggle (non-tract neurons) — gated so neutral fully freezes
      const jiggle = 0.012 * (1.0 - isTract) * (1.0 + lvlBoost * 2.5) * motionGate;
      const jX = Math.sin(time * 5.0 + i) * jiggle;
      const jY = Math.cos(time * 6.2 + i * 2.0) * jiggle;
      const jZ = Math.sin(time * 4.1 - i) * jiggle;

      target.set(x + jX, y + jY, z + jZ);

      // color: locked around the cyan accent. Tighter hue band keeps the orb
      // visually matched to the card palette — no warm shifts on spikes.
      const baseHue = huev + p * 0.02;
      const currentHue = baseHue - spike * 0.02 - isTract * 0.02;
      const saturation = 0.7 + wave * 0.3;
      let lightness =
        (0.18 + wave * 0.16 + spike * 0.65 + isTract * 0.1) * shape.particleBrightness;
      if (lightness < 0) lightness = 0;
      else if (lightness > 1) lightness = 1;
      // wrap hue to [0,1)
      let hh = currentHue % 1;
      if (hh < 0) hh += 1;
      pColor.setHSL(hh, saturation, lightness);

      // smooth lerp position toward target
      const idx = i * 3;
      positions[idx] += (target.x - positions[idx]) * 0.12;
      positions[idx + 1] += (target.y - positions[idx + 1]) * 0.12;
      positions[idx + 2] += (target.z - positions[idx + 2]) * 0.12;

      dummy.position.set(positions[idx], positions[idx + 1], positions[idx + 2]);
      // tiny per-particle rotation gives shimmer
      const rot = time * shape.particleSpin + i * 0.013;
      dummy.rotation.set(rot, rot * 0.7, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, pColor);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  const size = shape.particleSize;
  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, count]}
      frustumCulled={false}
      key={shape.particleKind}
    >
      {shape.particleKind === "tetra" && <tetrahedronGeometry args={[size]} />}
      {shape.particleKind === "octa" && <octahedronGeometry args={[size]} />}
      {shape.particleKind === "icosa" && <icosahedronGeometry args={[size]} />}
      {shape.particleKind === "box" && <boxGeometry args={[size, size, size]} />}
      {shape.particleKind === "sphere" && <sphereGeometry args={[size, 6, 6]} />}
      {shape.particleKind === "plane" && <planeGeometry args={[size * 1.6, size * 1.6]} />}
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

function SceneTilt({ children }: { children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ pointer, clock }, delta) => {
    if (!g.current) return;
    const idleY = Math.sin(clock.elapsedTime * 0.18) * 0.05;
    const idleX = Math.cos(clock.elapsedTime * 0.12) * 0.03;
    const tgtY = pointer.x * 0.35 + idleY + clock.elapsedTime * 0.06; // slow auto-orbit
    const tgtX = -pointer.y * 0.18 + idleX;
    g.current.rotation.y += (tgtY - g.current.rotation.y) * Math.min(1, delta * 2);
    g.current.rotation.x += (tgtX - g.current.rotation.x) * Math.min(1, delta * 3);
  });
  return <group ref={g}>{children}</group>;
}

interface CoreSceneProps {
  state: CoreState;
  level: number;
  shape?: ShapeParams;
  dynamicFn?: ParticleFn | null;
}

export function CoreScene({ state, level, shape = DEFAULT_SHAPE, dynamicFn }: CoreSceneProps) {
  useEffect(() => {
    const fire = () => window.dispatchEvent(new Event("resize"));
    fire();
    const t1 = setTimeout(fire, 100);
    const t2 = setTimeout(fire, 500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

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
      <color attach="background" args={["#000000"]} />
      <fog attach="fog" args={["#000000", 4.5, 9]} />

      <Suspense fallback={null}>
        <SceneTilt>
          <VoiceSwarm state={state} level={level} shape={shape} dynamicFn={dynamicFn} />
        </SceneTilt>
      </Suspense>

      <EffectComposer multisampling={0} enableNormalPass={false}>
        <Bloom
          intensity={1.6}
          luminanceThreshold={0.0}
          luminanceSmoothing={0.5}
          mipmapBlur
          kernelSize={KernelSize.LARGE}
        />
        <ChromaticAberration
          offset={[0.0006, 0.001]}
          radialModulation={false}
          modulationOffset={0}
          blendFunction={BlendFunction.NORMAL}
        />
        <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.25} />
        <Vignette eskil={false} offset={0.18} darkness={0.9} />
        <ToneMapping />
      </EffectComposer>
    </Canvas>
  );
}
