"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, Sparkles, MeshDistortMaterial, Icosahedron } from "@react-three/drei";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { CoreState } from "@/lib/stateMachine";

const stateColors: Record<CoreState, THREE.Color> = {
  neutral: new THREE.Color("#46e7ff"),
  listening: new THREE.Color("#7be3ff"),
  thinking: new THREE.Color("#b59cff"),
  speaking: new THREE.Color("#ffb547"),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function CoreSphere({ state, level }: { state: CoreState; level: number }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const matRef = useRef<any>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const target = stateColors[state];

  useFrame((_, delta) => {
    if (meshRef.current) {
      meshRef.current.rotation.y += delta * 0.18;
      meshRef.current.rotation.x += delta * 0.09;
    }
    if (matRef.current) {
      const m = matRef.current;
      m.color?.lerp(target, Math.min(1, delta * 4));
      m.emissive?.lerp(target, Math.min(1, delta * 4));
      const targetDistort = 0.25 + level * 0.6 + (state === "thinking" ? 0.15 : 0);
      if (typeof m.distort === "number") m.distort += (targetDistort - m.distort) * Math.min(1, delta * 4);
      const targetSpeed = state === "speaking" ? 4 : state === "listening" ? 2.5 : state === "thinking" ? 3.2 : 1.2;
      if (typeof m.speed === "number") m.speed += (targetSpeed - m.speed) * Math.min(1, delta * 3);
    }
  });

  return (
    <group>
      <Icosahedron ref={meshRef} args={[1, 6]}>
        <MeshDistortMaterial
          ref={matRef}
          color={target}
          emissive={target}
          emissiveIntensity={2}
          roughness={0.3}
          metalness={0.2}
          distort={0.35}
          speed={2}
          toneMapped={false}
          transparent
          opacity={0.92}
        />
      </Icosahedron>
      {/* bright white inner pip */}
      <mesh>
        <sphereGeometry args={[0.32, 32, 32]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </mesh>
    </group>
  );
}

function OrbitRings({ state }: { state: CoreState }) {
  const g1 = useRef<THREE.Group>(null);
  const g2 = useRef<THREE.Group>(null);
  const g3 = useRef<THREE.Group>(null);
  const color = stateColors[state];
  const speed = state === "thinking" ? 2.2 : state === "speaking" ? 1.4 : 0.6;

  useFrame((_, delta) => {
    if (g1.current) g1.current.rotation.z += delta * speed * 0.5;
    if (g2.current) g2.current.rotation.x += delta * speed * 0.4;
    if (g3.current) g3.current.rotation.y -= delta * speed * 0.6;
  });

  return (
    <>
      <group ref={g1} rotation={[Math.PI / 3, 0, 0]}>
        <mesh>
          <torusGeometry args={[1.7, 0.018, 16, 200]} />
          <meshBasicMaterial color={color} transparent opacity={0.75} toneMapped={false} />
        </mesh>
      </group>
      <group ref={g2} rotation={[0, Math.PI / 4, Math.PI / 5]}>
        <mesh>
          <torusGeometry args={[2.05, 0.012, 16, 200]} />
          <meshBasicMaterial color={color} transparent opacity={0.55} toneMapped={false} />
        </mesh>
      </group>
      <group ref={g3} rotation={[Math.PI / 2.4, 0, 0]}>
        <mesh>
          <torusGeometry args={[2.5, 0.009, 16, 200]} />
          <meshBasicMaterial color={color} transparent opacity={0.38} toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}

function Shockwaves({ state }: { state: CoreState }) {
  const ref1 = useRef<THREE.Mesh>(null);
  const ref2 = useRef<THREE.Mesh>(null);
  const ref3 = useRef<THREE.Mesh>(null);
  const color = stateColors[state];

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const active = state === "speaking" || state === "listening";
    const baseSpeed = state === "speaking" ? 0.8 : state === "listening" ? -0.7 : 0;
    [ref1, ref2, ref3].forEach((r, i) => {
      if (!r.current) return;
      const raw = (t * baseSpeed + i * 0.6) % 1;
      const phase = raw < 0 ? raw + 1 : raw;
      const s = 1.4 + phase * 1.9;
      r.current.scale.setScalar(s);
      const mat = r.current.material as THREE.MeshBasicMaterial;
      mat.opacity = active ? (1 - phase) * 0.5 : 0;
      mat.color = color;
    });
  });

  return (
    <>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={i === 0 ? ref1 : i === 1 ? ref2 : ref3}>
          <ringGeometry args={[1.0, 1.025, 128]} />
          <meshBasicMaterial transparent opacity={0} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}

function Halo({ state }: { state: CoreState }) {
  const color = stateColors[state];
  return (
    <>
      <mesh>
        <sphereGeometry args={[3.6, 32, 32]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.10}
          side={THREE.BackSide}
          toneMapped={false}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[2.3, 32, 32]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.18}
          side={THREE.BackSide}
          toneMapped={false}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[1.45, 32, 32]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.28}
          side={THREE.BackSide}
          toneMapped={false}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </>
  );
}

interface CoreSceneProps {
  state: CoreState;
  level: number;
}

export function CoreScene({ state, level }: CoreSceneProps) {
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
      camera={{ position: [0, 0, 5.5], fov: 35 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      style={{ width: "100vw", height: "100vh", display: "block" }}
    >
      <color attach="background" args={["#03060c"]} />
      <fog attach="fog" args={["#03060c", 7, 16]} />
      <ambientLight intensity={0.35} />
      <pointLight position={[3, 2, 4]} intensity={2} color="#9cf3ff" />
      <pointLight position={[-3, -2, -2]} intensity={1.2} color="#b59cff" />
      <pointLight position={[0, 3, -3]} intensity={0.8} color="#ffb547" />

      <Halo state={state} />

      <Float speed={1.2} rotationIntensity={0.3} floatIntensity={0.4}>
        <CoreSphere state={state} level={level} />
      </Float>

      <OrbitRings state={state} />
      <Shockwaves state={state} />

      <Sparkles
        count={140}
        size={2}
        scale={[6, 6, 6]}
        speed={0.4}
        opacity={0.55}
        color={stateColors[state]}
      />
    </Canvas>
  );
}
