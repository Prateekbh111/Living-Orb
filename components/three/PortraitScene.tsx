"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  EffectComposer,
  Bloom,
  Vignette,
  ToneMapping,
} from "@react-three/postprocessing";
import { KernelSize } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import gsap from "gsap";
import type { CoreState } from "@/lib/stateMachine";
import type { WebcamHandle } from "@/hooks/useWebcam";

export interface PortraitParams {
  gridStride: number; // 1 = every pixel, 2 = every 2nd, etc.
  particleSize: number;
  depth: number; // how far back dark pixels push
  threshold: number; // luminance below this = invisible (silhouette)
  brightnessGain: number;
  spread: number; // world units across width
  jitter: number; // sub-pixel random offset
  driftAmp: number; // ambient drift
  edgeBoost: number; // simple horizontal-diff edge highlight
  monochrome: boolean; // true = use video color, false = state-hued
}

export const DEFAULT_PORTRAIT: PortraitParams = {
  gridStride: 2,
  particleSize: 0.018,
  depth: 0.8,
  threshold: 0.08,
  brightnessGain: 1.15,
  spread: 4.4,
  jitter: 0.4,
  driftAmp: 0.015,
  edgeBoost: 0.6,
  monochrome: false,
};

const stateHue: Record<CoreState, number> = {
  neutral: 0.55,
  listening: 0.5,
  thinking: 0.78,
  speaking: 0.06,
};

interface PortraitCloudProps {
  state: CoreState;
  level: number;
  cam: WebcamHandle;
  params: PortraitParams;
}

function PortraitCloud({ state, level, cam, params }: PortraitCloudProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  // Determine grid size from cam + stride
  const stride = Math.max(1, Math.floor(params.gridStride));
  const gridW = Math.floor(cam.width / stride);
  const gridH = Math.floor(cam.height / stride);
  const count = gridW * gridH;

  // Per-particle stable jitter offsets
  const jitter = useMemo(() => {
    const arr = new Float32Array(count * 2);
    for (let i = 0; i < count * 2; i += 2) {
      arr[i] = Math.random() - 0.5;
      arr[i + 1] = Math.random() - 0.5;
    }
    return arr;
  }, [count]);

  const hue = useRef({ v: stateHue.neutral });
  useEffect(() => {
    gsap.to(hue.current, { v: stateHue[state], duration: 1.0, ease: "power2.inOut" });
  }, [state]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pColor = useMemo(() => new THREE.Color(), []);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    if (cam.ready) cam.sample();
    const pix = cam.pixels;
    const cw = cam.width;
    const ch = cam.height;
    if (!pix || cw === 0) return;

    const time = clock.elapsedTime;
    const huev = hue.current.v;
    const aspect = cw / ch;
    const worldW = params.spread;
    const worldH = worldW / aspect;
    const cellW = worldW / gridW;
    const cellH = worldH / gridH;
    const halfW = worldW / 2;
    const halfH = worldH / 2;

    const depth = params.depth;
    const threshold = params.threshold * 255;
    const gain = params.brightnessGain;
    const drift = params.driftAmp * (1 + level * 0.8);
    const edgeK = params.edgeBoost;

    for (let gy = 0; gy < gridH; gy++) {
      for (let gx = 0; gx < gridW; gx++) {
        const i = gy * gridW + gx;
        // sample center pixel for this cell
        const px = Math.min(cw - 1, gx * stride + Math.floor(stride / 2));
        const py = Math.min(ch - 1, gy * stride + Math.floor(stride / 2));
        const pi = (py * cw + px) * 4;
        const r = pix[pi];
        const g = pix[pi + 1];
        const b = pix[pi + 2];
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

        // edge: difference with right neighbor
        let edge = 0;
        if (edgeK > 0 && px < cw - 1) {
          const ni = (py * cw + (px + 1)) * 4;
          const lum2 = 0.2126 * pix[ni] + 0.7152 * pix[ni + 1] + 0.0722 * pix[ni + 2];
          edge = Math.abs(lum2 - lum) / 255;
        }

        const visible = lum > threshold;
        const lumN = Math.min(1, (lum / 255) * gain + edge * edgeK * 0.5);

        const jx = jitter[i * 2];
        const jy = jitter[i * 2 + 1];

        const wx = gx * cellW - halfW + cellW * 0.5 + jx * cellW * params.jitter;
        const wy = -(gy * cellH - halfH + cellH * 0.5) + jy * cellH * params.jitter;
        // brighter pixels closer to camera; darker push back
        let wz = (lumN - 0.5) * depth;
        // ambient drift
        wz += Math.sin(time * 0.6 + i * 0.013) * drift;

        dummy.position.set(wx, wy, wz);
        dummy.rotation.set(time * 0.2 + i * 0.001, time * 0.15, 0);

        const scl = visible ? 0.55 + lumN * 1.6 : 0.0;
        dummy.scale.setScalar(scl);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        if (params.monochrome) {
          // use video color directly
          const sat = 0.0;
          const lig = Math.min(1, lumN);
          pColor.setHSL(0, sat, lig);
        } else {
          const h = (huev + (1 - lumN) * 0.05) % 1;
          const hh = h < 0 ? h + 1 : h;
          const sat = 0.55 + edge * 1.2;
          const lig = Math.min(1, 0.18 + lumN * 0.75 + edge * edgeK * 0.4);
          pColor.setHSL(hh, sat, lig);
        }
        mesh.setColorAt(i, pColor);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, count]}
      frustumCulled={false}
      key={`${gridW}x${gridH}`}
    >
      <tetrahedronGeometry args={[params.particleSize]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

function SceneTilt({ children }: { children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ pointer, clock }, delta) => {
    if (!g.current) return;
    const idleY = Math.sin(clock.elapsedTime * 0.18) * 0.04;
    const idleX = Math.cos(clock.elapsedTime * 0.12) * 0.025;
    const tgtY = pointer.x * 0.22 + idleY;
    const tgtX = -pointer.y * 0.12 + idleX;
    g.current.rotation.y += (tgtY - g.current.rotation.y) * Math.min(1, delta * 2);
    g.current.rotation.x += (tgtX - g.current.rotation.x) * Math.min(1, delta * 3);
  });
  return <group ref={g}>{children}</group>;
}

interface PortraitSceneProps {
  state: CoreState;
  level: number;
  cam: WebcamHandle;
  params?: PortraitParams;
}

export function PortraitScene({
  state,
  level,
  cam,
  params = DEFAULT_PORTRAIT,
}: PortraitSceneProps) {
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
      camera={{ position: [0, 0, 3.4], fov: 42 }}
      dpr={[1, 2]}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.05,
      }}
      style={{ width: "100vw", height: "100vh", display: "block" }}
    >
      <color attach="background" args={["#02030a"]} />
      <fog attach="fog" args={["#02030a", 4.5, 9]} />

      <Suspense fallback={null}>
        <SceneTilt>
          <PortraitCloud state={state} level={level} cam={cam} params={params} />
        </SceneTilt>
      </Suspense>

      <EffectComposer multisampling={2} enableNormalPass={false}>
        <Bloom
          intensity={0.8}
          luminanceThreshold={0.0}
          luminanceSmoothing={0.55}
          mipmapBlur
          kernelSize={KernelSize.LARGE}
        />
        <Vignette eskil={false} offset={0.22} darkness={0.9} />
        <ToneMapping />
      </EffectComposer>
    </Canvas>
  );
}
