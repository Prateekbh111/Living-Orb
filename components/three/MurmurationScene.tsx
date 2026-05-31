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

export interface BoidParams {
  count: number;
  perception: number;
  sepWeight: number;
  aliWeight: number;
  cohWeight: number;
  maxSpeed: number;
  maxForce: number;
  bound: number;
}

export const DEFAULT_BOIDS: BoidParams = {
  count: 6000,
  perception: 0.28,
  sepWeight: 1.6,
  aliWeight: 1.0,
  cohWeight: 0.9,
  maxSpeed: 1.6,
  maxForce: 3.5,
  bound: 2.4,
};

const stateHue: Record<CoreState, number> = {
  neutral: 0.58,
  listening: 0.5,
  thinking: 0.78,
  speaking: 0.06,
};

// State -> behavior modifiers
const stateBehavior: Record<
  CoreState,
  { cohesionMul: number; alignMul: number; sepMul: number; attractTo: THREE.Vector3; attractMul: number; speedMul: number }
> = {
  neutral: {
    cohesionMul: 0.8,
    alignMul: 0.9,
    sepMul: 1.0,
    attractTo: new THREE.Vector3(0, 0, 0),
    attractMul: 0.15,
    speedMul: 0.7,
  },
  listening: {
    cohesionMul: 1.6,
    alignMul: 1.3,
    sepMul: 0.9,
    attractTo: new THREE.Vector3(0, 0, 0),
    attractMul: 0.6,
    speedMul: 0.85,
  },
  thinking: {
    cohesionMul: 0.4,
    alignMul: 0.5,
    sepMul: 1.8,
    attractTo: new THREE.Vector3(0, 0, 0),
    attractMul: 0.1,
    speedMul: 1.4,
  },
  speaking: {
    cohesionMul: 0.9,
    alignMul: 1.5,
    sepMul: 1.0,
    attractTo: new THREE.Vector3(0, 0, 2.0), // surge toward viewer
    attractMul: 0.9,
    speedMul: 1.2,
  },
};

interface MurmurationProps {
  state: CoreState;
  level: number;
  params: BoidParams;
}

function Boids({ state, level, params }: MurmurationProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const { count } = params;

  // Per-boid buffers
  const positions = useMemo(() => {
    const a = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i += 3) {
      a[i] = (Math.random() - 0.5) * 2.2;
      a[i + 1] = (Math.random() - 0.5) * 2.2;
      a[i + 2] = (Math.random() - 0.5) * 2.2;
    }
    return a;
  }, [count]);

  const velocities = useMemo(() => {
    const a = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i += 3) {
      const r = 0.4;
      a[i] = (Math.random() - 0.5) * r;
      a[i + 1] = (Math.random() - 0.5) * r;
      a[i + 2] = (Math.random() - 0.5) * r;
    }
    return a;
  }, [count]);

  const accel = useMemo(() => new Float32Array(count * 3), [count]);

  // GSAP-tweened proxies for smooth state transitions
  const hue = useRef({ v: stateHue.neutral });
  const cohesionMul = useRef({ v: stateBehavior.neutral.cohesionMul });
  const alignMul = useRef({ v: stateBehavior.neutral.alignMul });
  const sepMul = useRef({ v: stateBehavior.neutral.sepMul });
  const attractMul = useRef({ v: stateBehavior.neutral.attractMul });
  const speedMul = useRef({ v: stateBehavior.neutral.speedMul });
  const attractTo = useRef(new THREE.Vector3(0, 0, 0));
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
    gsap.to(hue.current, { v: stateHue[state], duration: 1.1, ease: "power2.inOut" });
    gsap.to(cohesionMul.current, { v: b.cohesionMul, duration: dur, ease: "power2.out" });
    gsap.to(alignMul.current, { v: b.alignMul, duration: dur, ease: "power2.out" });
    gsap.to(sepMul.current, { v: b.sepMul, duration: dur, ease: "power2.out" });
    gsap.to(attractMul.current, { v: b.attractMul, duration: dur, ease: "power2.out" });
    gsap.to(speedMul.current, { v: b.speedMul, duration: dur, ease: "power2.out" });
    gsap.to(attractTo.current, {
      x: b.attractTo.x,
      y: b.attractTo.y,
      z: b.attractTo.z,
      duration: dur,
      ease: "power2.inOut",
    });
  }, [state]);

  // Scratch
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pColor = useMemo(() => new THREE.Color(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);
  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const forward = useMemo(() => new THREE.Vector3(0, 0, 1), []);

  // Spatial hash — Map<cellKey, indices[]>
  const grid = useMemo(() => new Map<number, number[]>(), []);

  useFrame((_, deltaRaw) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dt = Math.min(deltaRaw, 0.05); // clamp big spikes
    const lvl = smoothedLevel.current.v;
    const huev = hue.current.v;

    const perc = params.perception;
    const perc2 = perc * perc;
    const cellSize = perc;
    const invCell = 1 / cellSize;
    const sepW = params.sepWeight * sepMul.current.v;
    const aliW = params.aliWeight * alignMul.current.v;
    const cohW = params.cohWeight * cohesionMul.current.v;
    const attrW = attractMul.current.v * (1 + lvl * 0.8);
    const speedCap = params.maxSpeed * speedMul.current.v * (1 + lvl * 0.35);
    const forceCap = params.maxForce;
    const bound = params.bound;
    const ax = attractTo.current.x;
    const ay = attractTo.current.y;
    const az = attractTo.current.z;

    // 1) Build spatial hash
    grid.clear();
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      const cx = Math.floor(positions[ix] * invCell);
      const cy = Math.floor(positions[ix + 1] * invCell);
      const cz = Math.floor(positions[ix + 2] * invCell);
      // pack 3 ints into one (assumes each in [-256, 255])
      const key = (cx + 256) * 262144 + (cy + 256) * 512 + (cz + 256);
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = [];
        grid.set(key, bucket);
      }
      bucket.push(i);
    }

    // 2) For each boid: accumulate steering
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      const px = positions[ix];
      const py = positions[ix + 1];
      const pz = positions[ix + 2];
      const vx = velocities[ix];
      const vy = velocities[ix + 1];
      const vz = velocities[ix + 2];

      let sepX = 0, sepY = 0, sepZ = 0;
      let aliX = 0, aliY = 0, aliZ = 0;
      let cohX = 0, cohY = 0, cohZ = 0;
      let countNb = 0;
      let countSep = 0;

      const cx = Math.floor(px * invCell);
      const cy = Math.floor(py * invCell);
      const cz = Math.floor(pz * invCell);

      // Look at 3x3x3 = 27 cells
      for (let oz = -1; oz <= 1; oz++) {
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const key = (cx + ox + 256) * 262144 + (cy + oy + 256) * 512 + (cz + oz + 256);
            const bucket = grid.get(key);
            if (!bucket) continue;
            for (let b = 0; b < bucket.length; b++) {
              const j = bucket[b];
              if (j === i) continue;
              const jx = j * 3;
              const dx = positions[jx] - px;
              const dy = positions[jx + 1] - py;
              const dz = positions[jx + 2] - pz;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 > perc2 || d2 === 0) continue;

              countNb++;
              aliX += velocities[jx];
              aliY += velocities[jx + 1];
              aliZ += velocities[jx + 2];
              cohX += positions[jx];
              cohY += positions[jx + 1];
              cohZ += positions[jx + 2];

              // Separation weighted by inverse distance
              if (d2 < perc2 * 0.35) {
                const inv = 1 / Math.sqrt(d2);
                sepX -= dx * inv;
                sepY -= dy * inv;
                sepZ -= dz * inv;
                countSep++;
              }
            }
          }
        }
      }

      let aX = 0, aY = 0, aZ = 0;

      if (countNb > 0) {
        // Alignment: steer toward avg neighbor velocity
        const avgAx = aliX / countNb;
        const avgAy = aliY / countNb;
        const avgAz = aliZ / countNb;
        // Normalize avg to speedCap, then steer = avg - v
        const avgMag = Math.sqrt(avgAx * avgAx + avgAy * avgAy + avgAz * avgAz) || 1;
        const aScale = speedCap / avgMag;
        aX += (avgAx * aScale - vx) * aliW;
        aY += (avgAy * aScale - vy) * aliW;
        aZ += (avgAz * aScale - vz) * aliW;

        // Cohesion: steer toward neighbor centroid
        const cX = cohX / countNb - px;
        const cY = cohY / countNb - py;
        const cZ = cohZ / countNb - pz;
        const cMag = Math.sqrt(cX * cX + cY * cY + cZ * cZ) || 1;
        const cScale = speedCap / cMag;
        aX += (cX * cScale - vx) * cohW;
        aY += (cY * cScale - vy) * cohW;
        aZ += (cZ * cScale - vz) * cohW;
      }

      if (countSep > 0) {
        const sMag = Math.sqrt(sepX * sepX + sepY * sepY + sepZ * sepZ) || 1;
        const sScale = speedCap / sMag;
        aX += (sepX * sScale - vx) * sepW;
        aY += (sepY * sScale - vy) * sepW;
        aZ += (sepZ * sScale - vz) * sepW;
      }

      // Attractor (state-driven)
      if (attrW > 0.001) {
        const dxA = ax - px;
        const dyA = ay - py;
        const dzA = az - pz;
        const aMag = Math.sqrt(dxA * dxA + dyA * dyA + dzA * dzA) || 1;
        const aScale = speedCap / aMag;
        aX += (dxA * aScale - vx) * attrW;
        aY += (dyA * aScale - vy) * attrW;
        aZ += (dzA * aScale - vz) * attrW;
      }

      // Soft sphere boundary
      const r2 = px * px + py * py + pz * pz;
      if (r2 > bound * bound) {
        const r = Math.sqrt(r2);
        const push = (r - bound) * 6;
        aX -= (px / r) * push;
        aY -= (py / r) * push;
        aZ -= (pz / r) * push;
      }

      // Clamp force
      const fMag = Math.sqrt(aX * aX + aY * aY + aZ * aZ);
      if (fMag > forceCap) {
        const fs = forceCap / fMag;
        aX *= fs; aY *= fs; aZ *= fs;
      }

      accel[ix] = aX;
      accel[ix + 1] = aY;
      accel[ix + 2] = aZ;
    }

    // 3) Integrate + write matrices
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      let vx = velocities[ix] + accel[ix] * dt;
      let vy = velocities[ix + 1] + accel[ix + 1] * dt;
      let vz = velocities[ix + 2] + accel[ix + 2] * dt;

      // Clamp speed
      const sMag = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (sMag > speedCap) {
        const ss = speedCap / sMag;
        vx *= ss; vy *= ss; vz *= ss;
      }
      // Min speed for visible motion
      const minSpd = speedCap * 0.25;
      if (sMag < minSpd && sMag > 0.0001) {
        const ss = minSpd / sMag;
        vx *= ss; vy *= ss; vz *= ss;
      }

      velocities[ix] = vx;
      velocities[ix + 1] = vy;
      velocities[ix + 2] = vz;

      positions[ix] += vx * dt;
      positions[ix + 1] += vy * dt;
      positions[ix + 2] += vz * dt;

      // Orient to velocity (quaternion from forward to vel)
      tmpDir.set(vx, vy, vz).normalize();
      tmpQuat.setFromUnitVectors(forward, tmpDir);

      dummy.position.set(positions[ix], positions[ix + 1], positions[ix + 2]);
      dummy.quaternion.copy(tmpQuat);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Color: state hue + per-boid variation
      const speedNorm = Math.min(sMag / speedCap, 1);
      const h = (huev + (i % 40) * 0.0015) % 1;
      const sat = 0.62 + 0.22 * speedNorm;
      const lig = 0.4 + 0.42 * speedNorm;
      pColor.setHSL(h, sat, lig);
      mesh.setColorAt(i, pColor);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    // Subtly drift attractor with cursor/time for life
    upVec.set(0, 0, 0); // suppress lint
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} frustumCulled={false}>
      <coneGeometry args={[0.012, 0.045, 5]} />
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
    const tgtY = pointer.x * 0.35 + idleY + clock.elapsedTime * 0.04;
    const tgtX = -pointer.y * 0.18 + idleX;
    g.current.rotation.y += (tgtY - g.current.rotation.y) * Math.min(1, delta * 2);
    g.current.rotation.x += (tgtX - g.current.rotation.x) * Math.min(1, delta * 3);
  });
  return <group ref={g}>{children}</group>;
}

interface MurmurationSceneProps {
  state: CoreState;
  level: number;
  params?: BoidParams;
}

export function MurmurationScene({
  state,
  level,
  params = DEFAULT_BOIDS,
}: MurmurationSceneProps) {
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
      camera={{ position: [0, 0, 5.5], fov: 40 }}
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
      <fog attach="fog" args={["#02030a", 5, 11]} />

      <Suspense fallback={null}>
        <SceneTilt>
          <Boids state={state} level={level} params={params} />
        </SceneTilt>
      </Suspense>

      <EffectComposer multisampling={2} enableNormalPass={false}>
        <Bloom
          intensity={1.2}
          luminanceThreshold={0.0}
          luminanceSmoothing={0.55}
          mipmapBlur
          kernelSize={KernelSize.LARGE}
        />
        <Vignette eskil={false} offset={0.2} darkness={0.85} />
        <ToneMapping />
      </EffectComposer>
    </Canvas>
  );
}
