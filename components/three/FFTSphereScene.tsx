"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  EffectComposer,
  Bloom,
  ChromaticAberration,
  Vignette,
  ToneMapping,
} from "@react-three/postprocessing";
import { BlendFunction, KernelSize } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { CoreState } from "@/lib/stateMachine";
import type { MicFFTHandle } from "@/hooks/useMicFFT";

gsap.registerPlugin(useGSAP);

const GOLDEN = 1.61803398875;

export interface FFTSphereParams {
  count: number;
  baseRadius: number;
  spikeScale: number;
  binStart: number; // skip low-freq DC garbage
  binEnd: number; // upper bound (inclusive ratio of total bins)
  particleSize: number;
  particleSpin: number;
  brightness: number;
  idlePulseAmp: number;
}

export const DEFAULT_FFT: FFTSphereParams = {
  count: 22000,
  baseRadius: 1.05,
  spikeScale: 1.6,
  binStart: 0.02,
  binEnd: 0.45,
  particleSize: 0.008,
  particleSpin: 0.5,
  brightness: 1.0,
  idlePulseAmp: 0.05,
};

const stateHue: Record<CoreState, number> = {
  neutral: 0.55,
  listening: 0.5,
  thinking: 0.78,
  speaking: 0.06,
};

const stateBehavior: Record<
  CoreState,
  { spikeMul: number; pulseMul: number; spinMul: number; brightMul: number }
> = {
  neutral: { spikeMul: 0.4, pulseMul: 1.0, spinMul: 0.6, brightMul: 0.85 },
  listening: { spikeMul: 1.0, pulseMul: 1.2, spinMul: 0.9, brightMul: 1.0 },
  thinking: { spikeMul: 1.4, pulseMul: 1.6, spinMul: 1.6, brightMul: 1.05 },
  speaking: { spikeMul: 2.2, pulseMul: 1.0, spinMul: 1.1, brightMul: 1.25 },
};

interface SwarmProps {
  state: CoreState;
  fft: MicFFTHandle;
  params: FFTSphereParams;
}

function FFTSwarm({ state, fft, params }: SwarmProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const { count } = params;

  // Pre-compute fibonacci sphere directions + bin assignment per particle.
  const baseDirs = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const cosVal = 1.0 - (2.0 * i) / count;
      const theta = Math.acos(cosVal);
      const phi = (2.0 * Math.PI * i) / GOLDEN;
      const ix = i * 3;
      arr[ix] = Math.sin(theta) * Math.cos(phi);
      arr[ix + 1] = Math.sin(theta) * Math.sin(phi);
      arr[ix + 2] = Math.cos(theta);
    }
    return arr;
  }, [count]);

  // Per-particle smoothed radius offset (for less twitchy motion).
  const smoothR = useMemo(() => new Float32Array(count), [count]);

  // Per-particle bin index — assigned by angular phi sector (theta-symmetric).
  // Many particles share a bin; visually radiates that bin's amplitude.
  const binIdx = useMemo(() => {
    const arr = new Uint16Array(count);
    // Filled at render time once fft.binCount is known
    return arr;
  }, [count]);
  const binIdxReady = useRef(false);

  // GSAP-tweened proxies
  const hue = useRef({ v: stateHue.neutral });
  const spikeMul = useRef({ v: stateBehavior.neutral.spikeMul });
  const pulseMul = useRef({ v: stateBehavior.neutral.pulseMul });
  const spinMul = useRef({ v: stateBehavior.neutral.spinMul });
  const brightMul = useRef({ v: stateBehavior.neutral.brightMul });

  useEffect(() => {
    const b = stateBehavior[state];
    const dur = 1.0;
    gsap.to(hue.current, { v: stateHue[state], duration: 1.1, ease: "power2.inOut" });
    gsap.to(spikeMul.current, { v: b.spikeMul, duration: dur, ease: "power2.out" });
    gsap.to(pulseMul.current, { v: b.pulseMul, duration: dur, ease: "power2.out" });
    gsap.to(spinMul.current, { v: b.spinMul, duration: dur, ease: "power2.out" });
    gsap.to(brightMul.current, { v: b.brightMul, duration: dur, ease: "power2.out" });
  }, [state]);

  // Scratch
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pColor = useMemo(() => new THREE.Color(), []);

  useGSAP(() => {}); // ensure plugin registered

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const time = clock.elapsedTime;

    // Sample latest mic frame
    const lvl = fft.ready ? fft.sample() : 0;
    const bins = fft.bins;
    const totalBins = fft.binCount;

    // Map fft window
    const lo = Math.max(0, Math.floor(totalBins * params.binStart));
    const hi = Math.min(totalBins - 1, Math.floor(totalBins * params.binEnd));
    const usable = Math.max(1, hi - lo);

    if (!binIdxReady.current && totalBins > 0) {
      for (let i = 0; i < count; i++) {
        const ix = i * 3;
        const dx = baseDirs[ix];
        const dy = baseDirs[ix + 1];
        const dz = baseDirs[ix + 2];
        // Use both polar+azimuth to pick bin: gives radial bands that reflect spectrum.
        const phi = Math.atan2(dz, dx); // -pi..pi
        const theta = Math.acos(dy); // 0..pi
        const u = (phi / Math.PI + 1) * 0.5; // 0..1
        const v = theta / Math.PI; // 0..1
        // Stripe by latitude (v) for primary band, with secondary phi modulation
        const f = (v * 1.0 + u * 0.18 + (i % 11) * 0.002) % 1;
        binIdx[i] = lo + Math.floor(f * usable);
      }
      binIdxReady.current = true;
    }

    const huev = hue.current.v;
    const spikeK = params.spikeScale * spikeMul.current.v;
    const pulseAmp = params.idlePulseAmp * pulseMul.current.v;
    const spin = params.particleSpin * spinMul.current.v;
    const baseR = params.baseRadius;
    const idleBoost = 1 + lvl * 0.45;
    const bright = params.brightness * brightMul.current.v;

    // Global breathing pulse
    const pulse = 1.0 + Math.sin(time * 1.4) * pulseAmp * 0.5;

    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      const dx = baseDirs[ix];
      const dy = baseDirs[ix + 1];
      const dz = baseDirs[ix + 2];

      // Bin amplitude 0..1
      const amp = totalBins > 0 ? bins[binIdx[i]] / 255 : 0;

      // Target radius: base + spike * amp + tiny per-particle noise
      const noise = Math.sin(i * 0.91 + time * 0.7) * 0.005;
      const targetR = (baseR + amp * amp * spikeK + noise) * pulse * idleBoost;

      // Smooth toward target
      smoothR[i] += (targetR - smoothR[i]) * 0.22;

      const r = smoothR[i];
      const x = dx * r;
      const y = dy * r;
      const z = dz * r;

      dummy.position.set(x, y, z);
      const rot = time * spin + i * 0.013;
      dummy.rotation.set(rot, rot * 0.7, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Color: hue shifted by amplitude, brightness drives lightness
      const ampPow = amp * amp;
      const h = (huev - ampPow * 0.18 + (i % 30) * 0.0008) % 1;
      const sat = 0.65 + 0.3 * ampPow;
      let lig = (0.32 + 0.5 * ampPow + lvl * 0.1) * bright;
      if (lig > 1) lig = 1;
      const hh = h < 0 ? h + 1 : h;
      pColor.setHSL(hh, sat, lig);
      mesh.setColorAt(i, pColor);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  const size = params.particleSize;
  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} frustumCulled={false}>
      <tetrahedronGeometry args={[size]} />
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
    const tgtY = pointer.x * 0.35 + idleY + clock.elapsedTime * 0.05;
    const tgtX = -pointer.y * 0.18 + idleX;
    g.current.rotation.y += (tgtY - g.current.rotation.y) * Math.min(1, delta * 2);
    g.current.rotation.x += (tgtX - g.current.rotation.x) * Math.min(1, delta * 3);
  });
  return <group ref={g}>{children}</group>;
}

interface FFTSphereSceneProps {
  state: CoreState;
  fft: MicFFTHandle;
  params?: FFTSphereParams;
}

export function FFTSphereScene({
  state,
  fft,
  params = DEFAULT_FFT,
}: FFTSphereSceneProps) {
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
      dpr={[1, 2]}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.1,
      }}
      style={{ width: "100vw", height: "100vh", display: "block" }}
    >
      <color attach="background" args={["#02030a"]} />
      <fog attach="fog" args={["#02030a", 4.5, 9]} />

      <Suspense fallback={null}>
        <SceneTilt>
          <FFTSwarm state={state} fft={fft} params={params} />
        </SceneTilt>
      </Suspense>

      <EffectComposer multisampling={4} enableNormalPass={false}>
        <Bloom
          intensity={1.5}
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
        <Vignette eskil={false} offset={0.18} darkness={0.9} />
        <ToneMapping />
      </EffectComposer>
    </Canvas>
  );
}
