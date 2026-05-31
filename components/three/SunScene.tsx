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

gsap.registerPlugin(useGSAP);

const GOLDEN = 1.61803398875;

export interface SunParams {
  surfaceCount: number;
  prominenceCount: number;
  radius: number;
  granulationAmp: number;
  prominenceHeight: number;
  particleSize: number;
  groundHeight: number;
  groundScale: number;
}

export const DEFAULT_SUN: SunParams = {
  surfaceCount: 22000,
  prominenceCount: 1200,
  radius: 1.0,
  granulationAmp: 0.06,
  prominenceHeight: 0.55,
  particleSize: 0.012,
  groundHeight: -1.6,
  groundScale: 8.0,
};

// State drives hue, activity, flare intensity
const stateBehavior: Record<
  CoreState,
  { hue: number; activity: number; flareMul: number; brightMul: number }
> = {
  neutral: { hue: 0.08, activity: 0.6, flareMul: 0.5, brightMul: 0.9 },
  listening: { hue: 0.1, activity: 1.0, flareMul: 0.7, brightMul: 1.0 },
  thinking: { hue: 0.78, activity: 1.6, flareMul: 1.2, brightMul: 1.05 },
  speaking: { hue: 0.04, activity: 1.4, flareMul: 2.2, brightMul: 1.35 },
};

interface SunCoreProps {
  state: CoreState;
  level: number;
  params: SunParams;
  groundUniforms: {
    uTime: { value: number };
    uIntensity: { value: number };
    uColor: { value: THREE.Color };
    uSunY: { value: number };
    uRadius: { value: number };
  };
  haloUniforms: {
    uTime: { value: number };
    uIntensity: { value: number };
    uColor: { value: THREE.Color };
  };
}

function SunCore({ state, level, params, groundUniforms, haloUniforms }: SunCoreProps) {
  const surfRef = useRef<THREE.InstancedMesh>(null);
  const promRef = useRef<THREE.InstancedMesh>(null);
  const haloRef = useRef<THREE.Mesh>(null);

  const { surfaceCount, prominenceCount } = params;

  // Fibonacci sphere directions for surface particles
  const surfDirs = useMemo(() => {
    const arr = new Float32Array(surfaceCount * 3);
    for (let i = 0; i < surfaceCount; i++) {
      const cosVal = 1.0 - (2.0 * i) / surfaceCount;
      const theta = Math.acos(cosVal);
      const phi = (2.0 * Math.PI * i) / GOLDEN;
      const ix = i * 3;
      arr[ix] = Math.sin(theta) * Math.cos(phi);
      arr[ix + 1] = Math.sin(theta) * Math.sin(phi);
      arr[ix + 2] = Math.cos(theta);
    }
    return arr;
  }, [surfaceCount]);

  // Pre-baked prominence arc params per particle:
  // anchor point on sphere (dir), arc apex direction, arc height, phase, speed
  const promData = useMemo(() => {
    const data = new Float32Array(prominenceCount * 9);
    for (let i = 0; i < prominenceCount; i++) {
      // Anchor random on sphere
      const u = Math.random();
      const v = Math.random();
      const theta = Math.acos(1 - 2 * u);
      const phi = 2 * Math.PI * v;
      const ax = Math.sin(theta) * Math.cos(phi);
      const ay = Math.sin(theta) * Math.sin(phi);
      const az = Math.cos(theta);
      // Apex direction: anchor pushed up and tangentially
      const tx = -Math.sin(phi);
      const tz = Math.cos(phi);
      const apexLift = 0.8 + Math.random() * 0.8;
      const tangentMix = (Math.random() - 0.5) * 1.6;
      const apx = ax * apexLift + tx * tangentMix;
      const apy = ay * apexLift + (Math.random() - 0.2) * 0.4;
      const apz = az * apexLift + tz * tangentMix;
      const ix = i * 9;
      data[ix] = ax; data[ix + 1] = ay; data[ix + 2] = az;
      data[ix + 3] = apx; data[ix + 4] = apy; data[ix + 5] = apz;
      data[ix + 6] = Math.random(); // phase
      data[ix + 7] = 0.4 + Math.random() * 0.9; // speed
      data[ix + 8] = Math.random(); // size factor
    }
    return data;
  }, [prominenceCount]);

  // GSAP-tweened proxies
  const hue = useRef({ v: stateBehavior.neutral.hue });
  const activity = useRef({ v: stateBehavior.neutral.activity });
  const flareMul = useRef({ v: stateBehavior.neutral.flareMul });
  const brightMul = useRef({ v: stateBehavior.neutral.brightMul });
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
    gsap.to(hue.current, { v: b.hue, duration: 1.2, ease: "power2.inOut" });
    gsap.to(activity.current, { v: b.activity, duration: dur, ease: "power2.out" });
    gsap.to(flareMul.current, { v: b.flareMul, duration: dur, ease: "power2.out" });
    gsap.to(brightMul.current, { v: b.brightMul, duration: dur, ease: "power2.out" });
  }, [state]);

  // Scratch
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pColor = useMemo(() => new THREE.Color(), []);

  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    const lvl = smoothedLevel.current.v;
    const huev = hue.current.v;
    const act = activity.current.v;
    const flareK = flareMul.current.v * (1 + lvl * 1.2);
    const bright = brightMul.current.v * (1 + lvl * 0.25);
    const baseR = params.radius;
    const granAmp = params.granulationAmp;
    const sz = params.particleSize;

    // ----- Surface particles (granulation) -----
    const surf = surfRef.current;
    if (surf) {
      for (let i = 0; i < surfaceCount; i++) {
        const ix = i * 3;
        const dx = surfDirs[ix];
        const dy = surfDirs[ix + 1];
        const dz = surfDirs[ix + 2];

        // Granulation noise: per-particle pseudo-random + time-driven
        const seed = Math.sin(i * 12.9898) * 43758.5453;
        const n1 = Math.sin(seed + time * act * 1.4);
        const n2 = Math.sin(seed * 1.7 + time * act * 0.7);
        const cell = (n1 * 0.5 + n2 * 0.5);
        const heat = cell * 0.5 + 0.5; // 0..1

        // Sunspot rare cool patches
        const spotChance = Math.sin(seed * 0.13 + time * 0.18);
        const isSpot = spotChance > 0.92 ? (spotChance - 0.92) / 0.08 : 0;
        const cool = isSpot * 0.85;

        // Radius perturbation = boiling surface
        const r = baseR + cell * granAmp + lvl * 0.06;
        const x = dx * r;
        const y = dy * r;
        const z = dz * r;

        dummy.position.set(x, y, z);
        dummy.rotation.set(time * 0.3 + i * 0.013, time * 0.2, 0);
        dummy.scale.setScalar(1.0 + heat * 0.4);
        dummy.updateMatrix();
        surf.setMatrixAt(i, dummy.matrix);

        // Color: heat → bright yellow-white. Spots → dark red.
        const localHue = (huev + heat * 0.04 - cool * 0.05) % 1;
        const hh = localHue < 0 ? localHue + 1 : localHue;
        const sat = 0.85 - heat * 0.35 + cool * 0.15;
        let lig = (0.32 + heat * 0.55 - cool * 0.32) * bright;
        if (lig < 0.02) lig = 0.02;
        if (lig > 1) lig = 1;
        pColor.setHSL(hh, sat, lig);
        surf.setColorAt(i, pColor);
      }
      surf.instanceMatrix.needsUpdate = true;
      if (surf.instanceColor) surf.instanceColor.needsUpdate = true;
    }

    // ----- Prominence arcs -----
    const prom = promRef.current;
    if (prom) {
      for (let i = 0; i < prominenceCount; i++) {
        const ix = i * 9;
        const ax = promData[ix];
        const ay = promData[ix + 1];
        const az = promData[ix + 2];
        const apx = promData[ix + 3];
        const apy = promData[ix + 4];
        const apz = promData[ix + 5];
        const phase = promData[ix + 6];
        const speed = promData[ix + 7];
        const szFactor = promData[ix + 8];

        // t cycles 0..1 over the arc trajectory (anchor → apex → anchor)
        const cycle = (time * speed * 0.18 + phase) % 1;
        // Quadratic bezier-ish: t in [0,1] goes anchor → apex → opposite anchor along sphere
        const t = cycle;
        // Use sin curve for arc height (0 at endpoints, 1 at midpoint)
        const arc = Math.sin(t * Math.PI);
        // Position interpolation: anchor (1-t) + apex_t * arc_height
        const tx = ax * (1 - t) + (-ax) * t; // travels to opposite side
        const ty = ay * (1 - t) + (-ay) * t;
        const tz = az * (1 - t) + (-az) * t;
        const liftScale = arc * params.prominenceHeight * flareK * szFactor;
        const px = tx + apx * liftScale * 0.6;
        const py = ty + apy * liftScale * 0.6;
        const pz = tz + apz * liftScale * 0.6;

        // Radius from sphere center, scaled by sun radius
        const r = baseR + arc * params.prominenceHeight * flareK * szFactor;
        const len = Math.sqrt(px * px + py * py + pz * pz) || 1;
        const nx = (px / len) * r;
        const ny = (py / len) * r;
        const nz = (pz / len) * r;

        dummy.position.set(nx, ny, nz);
        dummy.rotation.set(time * 0.5 + i * 0.017, time * 0.4, 0);
        dummy.scale.setScalar(1.0 + arc * 1.2);
        dummy.updateMatrix();
        prom.setMatrixAt(i, dummy.matrix);

        // Hotter at apex, fade at endpoints
        const h = (huev + 0.02) % 1;
        const hh = h < 0 ? h + 1 : h;
        let lig = 0.45 + arc * 0.5;
        lig *= bright;
        if (lig > 1) lig = 1;
        pColor.setHSL(hh, 0.95, lig);
        prom.setColorAt(i, pColor);
      }
      prom.instanceMatrix.needsUpdate = true;
      if (prom.instanceColor) prom.instanceColor.needsUpdate = true;
    }

    // ----- Ground shader update -----
    groundUniforms.uTime.value = time;
    groundUniforms.uIntensity.value = bright;
    groundUniforms.uColor.value.setHSL(huev, 0.85, 0.55);
    groundUniforms.uSunY.value = 0; // sun centred at origin

    haloUniforms.uTime.value = time;
    haloUniforms.uIntensity.value = bright;
    haloUniforms.uColor.value.setHSL(huev, 0.95, 0.6);

    // suppress unused
    void sz;
  });

  return (
    <group>
      {/* Sun surface */}
      <instancedMesh
        ref={surfRef}
        args={[undefined, undefined, surfaceCount]}
        frustumCulled={false}
      >
        <tetrahedronGeometry args={[params.particleSize]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* Prominence arc particles */}
      <instancedMesh
        ref={promRef}
        args={[undefined, undefined, prominenceCount]}
        frustumCulled={false}
      >
        <tetrahedronGeometry args={[params.particleSize * 1.4]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* Halo billboard behind sun */}
      <mesh ref={haloRef} position={[0, 0, -0.5]}>
        <planeGeometry args={[params.radius * 6, params.radius * 6]} />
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
              float falloff = pow(core, 2.0);
              float flicker = 0.94 + 0.06 * sin(uTime * 2.3);
              vec3 col = uColor * falloff * uIntensity * flicker;
              gl_FragColor = vec4(col, falloff);
            }
          `}
        />
      </mesh>

    </group>
  );
}

function GroundPool({
  uniforms,
  height,
  scale,
}: {
  uniforms: {
    uTime: { value: number };
    uIntensity: { value: number };
    uColor: { value: THREE.Color };
    uSunY: { value: number };
    uRadius: { value: number };
  };
  height: number;
  scale: number;
}) {
  return (
    <mesh position={[0, height, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[scale, scale, 1, 1]} />
      <shaderMaterial
        uniforms={uniforms}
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
          uniform float uRadius;
          varying vec2 vUv;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            float a = hash(i);
            float b = hash(i + vec2(1.0, 0.0));
            float c = hash(i + vec2(0.0, 1.0));
            float d = hash(i + vec2(1.0, 1.0));
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
          }

          void main() {
            vec2 p = vUv - 0.5;
            float d = length(p);

            float pool = smoothstep(0.5, 0.0, d);
            float hotCore = pow(pool, 3.5);
            float wide = pow(pool, 1.4);

            float n = vnoise(p * 8.0 + uTime * 0.05);
            float n2 = vnoise(p * 22.0 - uTime * 0.08);

            float flicker = 0.92 + 0.08 * sin(uTime * 4.0 + d * 14.0);

            float ring = smoothstep(0.34, 0.42, d) - smoothstep(0.42, 0.5, d);

            vec3 baseDark = vec3(0.012, 0.014, 0.022);
            vec3 hot = uColor * (hotCore * 2.4 + wide * 0.45) * uIntensity * flicker;
            hot *= (0.85 + 0.3 * n) * (0.92 + 0.15 * n2);
            vec3 dust = uColor * 0.12 * ring;

            vec3 col = baseDark + hot + dust;

            float vignette = smoothstep(0.5, 0.32, d);
            col *= 0.35 + vignette * 0.8;

            gl_FragColor = vec4(col, 1.0);
          }
        `}
      />
    </mesh>
  );
}

function SceneTilt({ children }: { children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ pointer, clock }, delta) => {
    if (!g.current) return;
    const idleY = Math.sin(clock.elapsedTime * 0.18) * 0.05;
    const idleX = Math.cos(clock.elapsedTime * 0.12) * 0.03;
    const tgtY = pointer.x * 0.25 + idleY + clock.elapsedTime * 0.04;
    const tgtX = -pointer.y * 0.1 + idleX;
    g.current.rotation.y += (tgtY - g.current.rotation.y) * Math.min(1, delta * 2);
    g.current.rotation.x += (tgtX - g.current.rotation.x) * Math.min(1, delta * 3);
  });
  return <group ref={g}>{children}</group>;
}

interface SunSceneProps {
  state: CoreState;
  level: number;
  params?: SunParams;
}

export function SunScene({ state, level, params = DEFAULT_SUN }: SunSceneProps) {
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

  const groundUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uColor: { value: new THREE.Color("#ffb060") },
      uSunY: { value: 0 },
      uRadius: { value: params.radius },
    }),
    [params.radius],
  );

  const haloUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uColor: { value: new THREE.Color("#ffb060") },
    }),
    [],
  );

  return (
    <Canvas
      camera={{ position: [0, 0.3, 4.6], fov: 38 }}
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
      <fog attach="fog" args={["#02030a", 5.0, 10]} />

      <Suspense fallback={null}>
        {/* Sun tilts; ground stays level so the cast-light pool stays under it */}
        <group position={[0, 0.4, 0]}>
          <SceneTilt>
            <SunCore
              state={state}
              level={level}
              params={params}
              groundUniforms={groundUniforms}
              haloUniforms={haloUniforms}
            />
          </SceneTilt>
        </group>
        <GroundPool
          uniforms={groundUniforms}
          height={params.groundHeight}
          scale={params.groundScale}
        />
      </Suspense>

      <EffectComposer multisampling={4} enableNormalPass={false}>
        <Bloom
          intensity={1.8}
          luminanceThreshold={0.0}
          luminanceSmoothing={0.5}
          mipmapBlur
          kernelSize={KernelSize.LARGE}
        />
        <ChromaticAberration
          offset={[0.0008, 0.0012]}
          radialModulation={false}
          modulationOffset={0}
          blendFunction={BlendFunction.NORMAL}
        />
        <Vignette eskil={false} offset={0.22} darkness={0.92} />
        <ToneMapping />
      </EffectComposer>
    </Canvas>
  );
}
