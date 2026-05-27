"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  Float,
  Sparkles,
  Environment,
  shaderMaterial,
} from "@react-three/drei";
import { extend, type ThreeElement } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { CoreState } from "@/lib/stateMachine";

// State → color (Three vec3)
const stateColors: Record<CoreState, THREE.Color> = {
  neutral: new THREE.Color("#46e7ff"),
  listening: new THREE.Color("#7be3ff"),
  thinking: new THREE.Color("#b59cff"),
  speaking: new THREE.Color("#ffb547"),
};

// Custom shader for the inner core — fresnel + audio-displaced surface.
const CoreMaterial = shaderMaterial(
  {
    uTime: 0,
    uLevel: 0,
    uColor: new THREE.Color("#46e7ff"),
    uIntensity: 1.0,
  },
  /* glsl */ `
    varying vec3 vNormal;
    varying vec3 vPosition;
    uniform float uTime;
    uniform float uLevel;

    // 3D simplex noise (Ashima)
    vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
    vec4 mod289v(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
    vec4 permute(vec4 x){return mod289v(((x*34.0)+1.0)*x);}
    vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
    float snoise(vec3 v){
      const vec2 C=vec2(1.0/6.0,1.0/3.0);
      const vec4 D=vec4(0.0,0.5,1.0,2.0);
      vec3 i=floor(v+dot(v,C.yyy));
      vec3 x0=v-i+dot(i,C.xxx);
      vec3 g=step(x0.yzx,x0.xyz);
      vec3 l=1.0-g;
      vec3 i1=min(g.xyz,l.zxy);
      vec3 i2=max(g.xyz,l.zxy);
      vec3 x1=x0-i1+C.xxx;
      vec3 x2=x0-i2+C.yyy;
      vec3 x3=x0-D.yyy;
      i=mod289(i);
      vec4 p=permute(permute(permute(
        i.z+vec4(0.0,i1.z,i2.z,1.0))
        +i.y+vec4(0.0,i1.y,i2.y,1.0))
        +i.x+vec4(0.0,i1.x,i2.x,1.0));
      float n_=0.142857142857;
      vec3 ns=n_*D.wyz-D.xzx;
      vec4 j=p-49.0*floor(p*ns.z*ns.z);
      vec4 x_=floor(j*ns.z);
      vec4 y_=floor(j-7.0*x_);
      vec4 x=x_*ns.x+ns.yyyy;
      vec4 y=y_*ns.x+ns.yyyy;
      vec4 h=1.0-abs(x)-abs(y);
      vec4 b0=vec4(x.xy,y.xy);
      vec4 b1=vec4(x.zw,y.zw);
      vec4 s0=floor(b0)*2.0+1.0;
      vec4 s1=floor(b1)*2.0+1.0;
      vec4 sh=-step(h,vec4(0.0));
      vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
      vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
      vec3 p0=vec3(a0.xy,h.x);
      vec3 p1=vec3(a0.zw,h.y);
      vec3 p2=vec3(a1.xy,h.z);
      vec3 p3=vec3(a1.zw,h.w);
      vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
      p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
      vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
      m=m*m;
      return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
    }

    void main(){
      vNormal = normalize(normalMatrix * normal);
      float n = snoise(position * 1.8 + uTime * 0.35);
      float displacement = 0.18 + 0.45 * uLevel;
      vec3 displaced = position + normal * n * displacement;
      vPosition = displaced;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
    }
  `,
  /* glsl */ `
    varying vec3 vNormal;
    varying vec3 vPosition;
    uniform vec3 uColor;
    uniform float uIntensity;
    uniform float uTime;
    void main(){
      vec3 viewDir = normalize(cameraPosition - vPosition);
      float fres = pow(1.0 - max(dot(vNormal, viewDir), 0.0), 2.2);
      float pulse = 0.85 + 0.15 * sin(uTime * 2.0);
      vec3 col = uColor * (0.35 + 1.6 * fres) * uIntensity * pulse;
      // soft inner glow
      col += uColor * 0.4 * pow(fres, 4.0) * 3.0;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
);

extend({ CoreMaterial });

type CoreMaterialImpl = THREE.ShaderMaterial & {
  uTime: number;
  uLevel: number;
  uColor: THREE.Color;
  uIntensity: number;
};

declare module "@react-three/fiber" {
  interface ThreeElements {
    coreMaterial: ThreeElement<typeof CoreMaterial>;
  }
}

function CoreSphere({ state, level }: { state: CoreState; level: number }) {
  const matRef = useRef<CoreMaterialImpl>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const targetColor = useMemo(() => stateColors[state].clone(), [state]);

  useFrame((_, delta) => {
    if (matRef.current) {
      matRef.current.uTime += delta;
      // smooth level approach
      matRef.current.uLevel += (level - matRef.current.uLevel) * Math.min(1, delta * 8);
      // smooth color crossfade
      matRef.current.uColor.lerp(targetColor, Math.min(1, delta * 3));
      matRef.current.uIntensity +=
        ((state === "speaking" ? 1.6 : state === "listening" ? 1.25 : state === "thinking" ? 1.1 : 0.9) -
          matRef.current.uIntensity) *
        Math.min(1, delta * 4);
    }
    if (meshRef.current) {
      meshRef.current.rotation.y += delta * 0.15;
      meshRef.current.rotation.x += delta * 0.08;
    }
  });

  return (
    <mesh ref={meshRef}>
      <icosahedronGeometry args={[1, 32]} />
      <coreMaterial ref={matRef} attach="material" />
    </mesh>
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
          <torusGeometry args={[1.6, 0.012, 16, 200]} />
          <meshBasicMaterial color={color} transparent opacity={0.6} toneMapped={false} />
        </mesh>
      </group>
      <group ref={g2} rotation={[0, Math.PI / 4, Math.PI / 5]}>
        <mesh>
          <torusGeometry args={[1.9, 0.008, 16, 200]} />
          <meshBasicMaterial color={color} transparent opacity={0.4} toneMapped={false} />
        </mesh>
      </group>
      <group ref={g3} rotation={[Math.PI / 2.4, 0, 0]}>
        <mesh>
          <torusGeometry args={[2.25, 0.006, 16, 200]} />
          <meshBasicMaterial color={color} transparent opacity={0.28} toneMapped={false} />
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
    const refs = [ref1, ref2, ref3];
    refs.forEach((r, i) => {
      if (!r.current) return;
      const phase = (t * baseSpeed + i * 0.6) % 1;
      const s = 1.3 + phase * 1.8;
      r.current.scale.setScalar(s);
      const mat = r.current.material as THREE.MeshBasicMaterial;
      mat.opacity = active ? (1 - phase) * 0.35 : 0;
      mat.color = color;
    });
  });

  return (
    <>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={i === 0 ? ref1 : i === 1 ? ref2 : ref3}>
          <ringGeometry args={[1.0, 1.02, 128]} />
          <meshBasicMaterial transparent opacity={0} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}

interface CoreSceneProps {
  state: CoreState;
  level: number;
}

export function CoreScene({ state, level }: CoreSceneProps) {
  return (
    <Canvas
      camera={{ position: [0, 0, 5.5], fov: 35 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      style={{ width: "100%", height: "100%" }}
    >
      <color attach="background" args={["#03060c"]} />
      <fog attach="fog" args={["#03060c", 6, 14]} />
      <ambientLight intensity={0.2} />
      <pointLight position={[3, 2, 4]} intensity={0.6} color="#46e7ff" />
      <pointLight position={[-3, -2, -2]} intensity={0.4} color="#b59cff" />

      {/* Outer halo sprite — fakes bloom without postprocessing. */}
      <mesh>
        <sphereGeometry args={[3.2, 32, 32]} />
        <meshBasicMaterial
          color={stateColors[state]}
          transparent
          opacity={0.06}
          side={THREE.BackSide}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[2.0, 32, 32]} />
        <meshBasicMaterial
          color={stateColors[state]}
          transparent
          opacity={0.12}
          side={THREE.BackSide}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>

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
        opacity={0.6}
        color={stateColors[state]}
      />

      <Environment preset="night" />

    </Canvas>
  );
}
