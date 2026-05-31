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
import { useGSAP } from "@gsap/react";
import type { CoreState } from "@/lib/stateMachine";

gsap.registerPlugin(useGSAP);

export interface GatherParams {
  count: number;
  outerRadius: number;
  coreRadius: number;
  spiralTightness: number; // angular speed per unit at radius 1
  inwardSpeed: number;
  settleDamp: number;
  particleSize: number;
  zSpread: number;
  jitter: number;
  bgFade: number;
}

export const DEFAULT_GATHER: GatherParams = {
  count: 9000,
  outerRadius: 3.4,
  coreRadius: 0.22,
  spiralTightness: 1.4,
  inwardSpeed: 0.35,
  settleDamp: 0.92,
  particleSize: 0.012,
  zSpread: 0.6,
  jitter: 0.02,
  bgFade: 1.0,
};

const stateHue: Record<CoreState, number> = {
  neutral: 0.08,
  listening: 0.1,
  thinking: 0.78,
  speaking: 0.04,
};

interface StateBehavior {
  inwardMul: number;
  hueDriftMul: number;
  outerPulse: number; // briefly push outward
  coreFlare: number; // central pool brightness
}

const stateBehavior: Record<CoreState, StateBehavior> = {
  neutral: { inwardMul: 0.7, hueDriftMul: 0.5, outerPulse: 0, coreFlare: 0.85 },
  listening: { inwardMul: 1.1, hueDriftMul: 0.8, outerPulse: 0, coreFlare: 1.0 },
  thinking: { inwardMul: 1.6, hueDriftMul: 1.6, outerPulse: 0.0, coreFlare: 1.15 },
  speaking: { inwardMul: 1.3, hueDriftMul: 1.0, outerPulse: 0.18, coreFlare: 1.4 },
};

interface GatherProps {
  state: CoreState;
  level: number;
  params: GatherParams;
}

function GatherSwarm({ state, level, params }: GatherProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const coreHaloRef = useRef<THREE.Mesh>(null);
  const { count } = params;

  // Per-particle state: angle, radius, z, life
  const data = useMemo(() => {
    const arr = new Float32Array(count * 5);
    for (let i = 0; i < count; i++) {
      const ix = i * 5;
      arr[ix] = Math.random() * Math.PI * 2; // theta
      arr[ix + 1] = params.outerRadius * (0.4 + Math.random() * 0.6); // radius
      arr[ix + 2] = (Math.random() - 0.5) * params.zSpread; // z
      arr[ix + 3] = Math.random(); // life seed (offset)
      arr[ix + 4] = 0.6 + Math.random() * 0.5; // per-particle speed multiplier
    }
    return arr;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  // GSAP-tweened proxies
  const hue = useRef({ v: stateHue.neutral });
  const inwardMul = useRef({ v: stateBehavior.neutral.inwardMul });
  const hueDriftMul = useRef({ v: stateBehavior.neutral.hueDriftMul });
  const outerPulse = useRef({ v: 0 });
  const coreFlare = useRef({ v: stateBehavior.neutral.coreFlare });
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

  useEffect(() => {
    const b = stateBehavior[state];
    const dur = 1.0;
    gsap.to(hue.current, { v: stateHue[state], duration: 1.2, ease: "power2.inOut" });
    gsap.to(inwardMul.current, { v: b.inwardMul, duration: dur, ease: "power2.out" });
    gsap.to(hueDriftMul.current, { v: b.hueDriftMul, duration: dur, ease: "power2.out" });
    gsap.to(coreFlare.current, { v: b.coreFlare, duration: dur, ease: "power2.out" });
    // Outer pulse: fire on enter, decay
    gsap.fromTo(
      outerPulse.current,
      { v: b.outerPulse },
      { v: 0, duration: 1.4, ease: "power2.out" },
    );
  }, [state]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pColor = useMemo(() => new THREE.Color(), []);

  const haloUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uIntensity: { value: 1 },
      uColor: { value: new THREE.Color("#ffd28a") },
    }),
    [],
  );

  useFrame((_, deltaRaw) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dt = Math.min(deltaRaw, 0.05);
    const lvl = smoothedLevel.current.v;
    const huev = hue.current.v;
    const inK = params.inwardSpeed * inwardMul.current.v * (1 + lvl * 0.4);
    const angK = params.spiralTightness;
    const outerR = params.outerRadius;
    const coreR = params.coreRadius;
    const damp = params.settleDamp;
    const jitter = params.jitter;
    const pulse = outerPulse.current.v;

    haloUniforms.uTime.value += dt;
    haloUniforms.uIntensity.value = coreFlare.current.v * (1 + lvl * 0.6);
    haloUniforms.uColor.value.setHSL(huev, 0.85, 0.6);

    for (let i = 0; i < count; i++) {
      const ix = i * 5;
      let theta = data[ix];
      let r = data[ix + 1];
      let z = data[ix + 2];
      const lifeSeed = data[ix + 3];
      const speedM = data[ix + 4];

      // Outer-pulse: when state changes (esp. speaking) push particles back out briefly
      if (pulse > 0.001 && r < outerR) {
        r += pulse * 0.5 * speedM;
      }

      // Spiral inward: r decays, theta sweeps (faster at smaller r → log spiral)
      const inward = inK * speedM * dt * (1 + (outerR - r) * 0.04);
      r -= inward;
      // tighter spin at smaller radii
      const angularSpeed = angK * speedM * (1 + 0.6 / Math.max(r, 0.05));
      theta += angularSpeed * dt;

      // tiny jitter
      const jx = (Math.random() - 0.5) * jitter;
      const jy = (Math.random() - 0.5) * jitter;
      const jz = (Math.random() - 0.5) * jitter * 0.5;

      // Settle behavior: once inside coreR, particle slows + drifts in tight cluster, then respawns
      if (r < coreR) {
        // damp + jitter inside the pool
        r = r * damp + (Math.random() - 0.5) * 0.012;
        // small chance to "respawn" — life cycle so the pool stays animated
        if (Math.random() < 0.012) {
          r = outerR * (0.85 + Math.random() * 0.15);
          theta = Math.random() * Math.PI * 2;
          z = (Math.random() - 0.5) * params.zSpread;
        }
      }

      data[ix] = theta;
      data[ix + 1] = r;
      data[ix + 2] = z;

      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const px = cosT * r + jx;
      const py = sinT * r + jy;
      const pz = z + jz;

      dummy.position.set(px, py, pz);
      // mild rotation so particles shimmer
      dummy.rotation.set(theta + lifeSeed * 6, r * 2.3, 0);
      // smaller when near outer, brighter / fatter near core
      const sclBoost = 1.0 + (1.0 - Math.min(r / outerR, 1)) * 1.2;
      dummy.scale.setScalar(sclBoost);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Color: hue centered on state, slight drift by radius
      const ringFactor = 1 - Math.min(r / outerR, 1);
      const localH = (huev + ringFactor * 0.03 * hueDriftMul.current.v) % 1;
      const hh = localH < 0 ? localH + 1 : localH;
      const sat = 0.55 + ringFactor * 0.35;
      let lig = 0.18 + ringFactor * 0.6 + lvl * 0.08;
      if (lig > 1) lig = 1;
      pColor.setHSL(hh, sat, lig);
      mesh.setColorAt(i, pColor);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  const size = params.particleSize;

  return (
    <group>
      {/* Central pool halo: shader plane behind particles */}
      <mesh ref={coreHaloRef} position={[0, 0, -0.05]}>
        <planeGeometry args={[params.coreRadius * 14, params.coreRadius * 14]} />
        <shaderMaterial
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          uniforms={haloUniforms}
          vertexShader={`
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform float uTime;
            uniform float uIntensity;
            uniform vec3 uColor;
            varying vec2 vUv;
            void main() {
              vec2 p = vUv - 0.5;
              float d = length(p);
              float core = smoothstep(0.5, 0.0, d);
              float falloff = pow(core, 2.2);
              float inner = pow(core, 6.0);
              float flicker = 0.94 + 0.06 * sin(uTime * 2.3);
              vec3 col = uColor * (falloff * 0.85 + inner * 1.4) * uIntensity * flicker;
              gl_FragColor = vec4(col, falloff);
            }
          `}
        />
      </mesh>

      <instancedMesh
        ref={meshRef}
        args={[undefined, undefined, count]}
        frustumCulled={false}
      >
        <tetrahedronGeometry args={[size]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

function SceneTilt({ children }: { children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ pointer, clock }, delta) => {
    if (!g.current) return;
    const idleY = Math.sin(clock.elapsedTime * 0.15) * 0.04;
    const idleX = Math.cos(clock.elapsedTime * 0.1) * 0.025;
    const tgtY = pointer.x * 0.18 + idleY;
    const tgtX = -pointer.y * 0.1 + idleX;
    g.current.rotation.y += (tgtY - g.current.rotation.y) * Math.min(1, delta * 2);
    g.current.rotation.x += (tgtX - g.current.rotation.x) * Math.min(1, delta * 3);
  });
  return <group ref={g}>{children}</group>;
}

interface GatheringSceneProps {
  state: CoreState;
  level: number;
  params?: GatherParams;
}

export function GatheringScene({
  state,
  level,
  params = DEFAULT_GATHER,
}: GatheringSceneProps) {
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
      camera={{ position: [0, 0, 4.6], fov: 42 }}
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
      <fog attach="fog" args={["#02030a", 5.5, 10]} />

      <Suspense fallback={null}>
        <SceneTilt>
          <GatherSwarm state={state} level={level} params={params} />
        </SceneTilt>
      </Suspense>

      <EffectComposer multisampling={2} enableNormalPass={false}>
        <Bloom
          intensity={1.4}
          luminanceThreshold={0.0}
          luminanceSmoothing={0.55}
          mipmapBlur
          kernelSize={KernelSize.LARGE}
        />
        <Vignette eskil={false} offset={0.2} darkness={0.9} />
        <ToneMapping />
      </EffectComposer>
    </Canvas>
  );
}
