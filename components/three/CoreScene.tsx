"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { MeshTransmissionMaterial, shaderMaterial, Environment, Sparkles } from "@react-three/drei";
import { extend, type ThreeElement } from "@react-three/fiber";
import { Suspense, useEffect, useRef, useMemo } from "react";
import * as THREE from "three";
import type { CoreState } from "@/lib/stateMachine";

// Palette per state (the inner liquid gradient)
// Always a vibrant rainbow swirl; state rotates which color dominates.
const palettes: Record<CoreState, THREE.Color[]> = {
  neutral: [
    new THREE.Color("#1fa8ff"), // bright cyan-blue
    new THREE.Color("#ff2e8c"), // hot pink/magenta
    new THREE.Color("#ff3c2e"), // red-orange
    new THREE.Color("#ffa040"), // orange
  ],
  listening: [
    new THREE.Color("#1fd5f9"),
    new THREE.Color("#46e7ff"),
    new THREE.Color("#7c46ff"),
    new THREE.Color("#9cf3ff"),
  ],
  thinking: [
    new THREE.Color("#7c46ff"),
    new THREE.Color("#b59cff"),
    new THREE.Color("#ff3c6a"),
    new THREE.Color("#46e7ff"),
  ],
  speaking: [
    new THREE.Color("#ff3c6a"),
    new THREE.Color("#ffb547"),
    new THREE.Color("#ff7a36"),
    new THREE.Color("#ffd592"),
  ],
};

// Inner plasma shader — flowing rainbow blobs.
const PlasmaMaterial = shaderMaterial(
  {
    uTime: 0,
    uColorA: new THREE.Color("#46e7ff"),
    uColorB: new THREE.Color("#7c46ff"),
    uColorC: new THREE.Color("#ff3c6a"),
    uColorD: new THREE.Color("#ffb547"),
    uIntensity: 1.0,
  },
  /* vert */ `
    varying vec3 vPos;
    varying vec3 vNormal;
    void main() {
      vPos = position;
      vNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  /* frag */ `
    varying vec3 vPos;
    varying vec3 vNormal;
    uniform float uTime;
    uniform vec3 uColorA;
    uniform vec3 uColorB;
    uniform vec3 uColorC;
    uniform vec3 uColorD;
    uniform float uIntensity;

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

    void main() {
      // 4 flowing noise fields, sharpened
      float n1 = pow(snoise(vPos * 1.6 + vec3(uTime * 0.30, 0.0, 0.0)) * 0.5 + 0.5, 2.0);
      float n2 = pow(snoise(vPos * 2.1 + vec3(0.0, uTime * 0.27, 0.0)) * 0.5 + 0.5, 2.0);
      float n3 = pow(snoise(vPos * 2.5 + vec3(0.0, 0.0, uTime * 0.22)) * 0.5 + 0.5, 2.0);
      float n4 = pow(snoise(vPos * 1.3 + vec3(uTime * 0.18)) * 0.5 + 0.5, 2.0);

      // weighted blend (sharper because of pow)
      float sum = n1 + n2 + n3 + n4 + 0.0001;
      vec3 col = (uColorA * n1 + uColorB * n2 + uColorC * n3 + uColorD * n4) / sum;

      // boost saturation by exaggerating distance from gray
      float gray = dot(col, vec3(0.299, 0.587, 0.114));
      col = gray + (col - gray) * 1.6;

      col *= uIntensity * 1.4;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
);
extend({ PlasmaMaterial });

type PlasmaImpl = THREE.ShaderMaterial & {
  uTime: number;
  uColorA: THREE.Color;
  uColorB: THREE.Color;
  uColorC: THREE.Color;
  uColorD: THREE.Color;
  uIntensity: number;
};
declare module "@react-three/fiber" {
  interface ThreeElements {
    plasmaMaterial: ThreeElement<typeof PlasmaMaterial>;
  }
}

function PlasmaCore({ state, level }: { state: CoreState; level: number }) {
  const matRef = useRef<PlasmaImpl>(null);
  const matInnerRef = useRef<PlasmaImpl>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const innerRef = useRef<THREE.Mesh>(null);
  const target = palettes[state];

  useFrame((_, delta) => {
    if (meshRef.current) {
      meshRef.current.rotation.y += delta * 0.10;
      meshRef.current.rotation.x += delta * 0.04;
    }
    if (innerRef.current) {
      innerRef.current.rotation.y -= delta * 0.16;
      innerRef.current.rotation.z += delta * 0.07;
    }
    const speedBoost = state === "speaking" ? 2.5 : state === "listening" ? 1.6 : state === "thinking" ? 2.0 : 1.0;
    [matRef.current, matInnerRef.current].forEach((m, i) => {
      if (!m) return;
      m.uTime += delta * speedBoost * (i === 1 ? 1.4 : 1.0);
      m.uColorA.lerp(target[0], Math.min(1, delta * 3));
      m.uColorB.lerp(target[1], Math.min(1, delta * 3));
      m.uColorC.lerp(target[2], Math.min(1, delta * 3));
      m.uColorD.lerp(target[3], Math.min(1, delta * 3));
      const targetIntensity = 1.0 + level * 0.6;
      m.uIntensity += (targetIntensity - m.uIntensity) * Math.min(1, delta * 4);
    });
  });

  return (
    <group>
      {/* outer plasma layer */}
      <mesh ref={meshRef}>
        <sphereGeometry args={[1.0, 128, 128]} />
        <plasmaMaterial ref={matRef} attach="material" toneMapped={false} />
      </mesh>
      {/* inner plasma layer — counter-rotates, faster, adds volumetric depth */}
      <mesh ref={innerRef} scale={0.72}>
        <sphereGeometry args={[1.0, 96, 96]} />
        <plasmaMaterial
          ref={matInnerRef}
          attach="material"
          toneMapped={false}
          transparent
          opacity={0.7}
        />
      </mesh>
    </group>
  );
}

function GlassShell({ level }: { level: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const fresRef = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (ref.current) {
      ref.current.rotation.y -= delta * 0.05;
      const s = 1 + level * 0.04;
      ref.current.scale.setScalar(s);
    }
    if (fresRef.current) {
      fresRef.current.rotation.y -= delta * 0.05;
      const s = 1 + level * 0.04;
      fresRef.current.scale.setScalar(s);
    }
  });
  return (
    <>
      <mesh ref={ref}>
        <sphereGeometry args={[1.05, 128, 128]} />
        <meshPhysicalMaterial
          transparent
          opacity={0.32}
          roughness={0.02}
          metalness={0}
          transmission={0.5}
          thickness={0.15}
          ior={1.3}
          clearcoat={1}
          clearcoatRoughness={0.04}
          side={THREE.DoubleSide}
          envMapIntensity={1.2}
        />
      </mesh>
      {/* Fresnel rim shell — fakes thick-glass edge brightness for 3D feel */}
      <mesh ref={fresRef} scale={1.07}>
        <sphereGeometry args={[1.0, 96, 96]} />
        <shaderMaterial
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          uniforms={{ uColor: { value: new THREE.Color("#ffffff") } }}
          vertexShader={`
            varying vec3 vN; varying vec3 vP;
            void main(){
              vN = normalize(normalMatrix * normal);
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vP = mv.xyz;
              gl_Position = projectionMatrix * mv;
            }`}
          fragmentShader={`
            varying vec3 vN; varying vec3 vP;
            uniform vec3 uColor;
            void main(){
              vec3 V = normalize(-vP);
              float f = pow(1.0 - max(dot(vN, V), 0.0), 3.0);
              gl_FragColor = vec4(uColor * f * 1.4, f);
            }`}
        />
      </mesh>
    </>
  );
}

function Eyes() {
  // Pill-shaped white eyes: track mouse + occasional blink.
  const group = useRef<THREE.Group>(null);
  const leftEye = useRef<THREE.Mesh>(null);
  const rightEye = useRef<THREE.Mesh>(null);
  const nextBlinkRef = useRef(2 + Math.random() * 3);
  const blinkPhaseRef = useRef(0); // 0..1 progress through current blink

  useFrame(({ pointer, clock }, delta) => {
    if (!group.current) return;
    const maxShift = 0.085;
    const tx = pointer.x * maxShift;
    const ty = pointer.y * maxShift * 0.7;
    group.current.position.x += (tx - group.current.position.x) * Math.min(1, delta * 8);
    group.current.position.y += (0.02 + ty - group.current.position.y) * Math.min(1, delta * 8);

    // Blink scheduler
    const t = clock.elapsedTime;
    if (blinkPhaseRef.current > 0) {
      blinkPhaseRef.current += delta / 0.18; // 180ms blink
      if (blinkPhaseRef.current >= 1) blinkPhaseRef.current = 0;
    } else if (t >= nextBlinkRef.current) {
      blinkPhaseRef.current = 0.0001;
      nextBlinkRef.current = t + 2.8 + Math.random() * 3.2;
    }
    // scaleY curve: smooth squash 1 -> 0.05 -> 1 via sine
    const p = blinkPhaseRef.current;
    const closed = p > 0 ? Math.max(0.05, 1 - Math.sin(p * Math.PI) * 0.95) : 1;
    if (leftEye.current) leftEye.current.scale.y = closed;
    if (rightEye.current) rightEye.current.scale.y = closed;
  });

  return (
    <group ref={group} position={[0, 0.02, 1.02]} renderOrder={2}>
      <mesh ref={leftEye} position={[-0.16, 0, 0]}>
        <capsuleGeometry args={[0.06, 0.13, 8, 16]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} depthTest={true} />
      </mesh>
      <mesh ref={rightEye} position={[0.16, 0, 0]}>
        <capsuleGeometry args={[0.06, 0.13, 8, 16]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} depthTest={true} />
      </mesh>
    </group>
  );
}

function SceneTilt({ children }: { children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ pointer, clock }, delta) => {
    if (!g.current) return;
    const idleY = Math.sin(clock.elapsedTime * 0.25) * 0.07;
    const idleX = Math.cos(clock.elapsedTime * 0.18) * 0.04;
    const tgtY = pointer.x * 0.35 + idleY;
    const tgtX = -pointer.y * 0.18 + idleX;
    g.current.rotation.y += (tgtY - g.current.rotation.y) * Math.min(1, delta * 3);
    g.current.rotation.x += (tgtX - g.current.rotation.x) * Math.min(1, delta * 3);
  });
  return <group ref={g}>{children}</group>;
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

  const palette = useMemo(() => palettes[state], [state]);

  return (
    <Canvas
      camera={{ position: [0, 0, 4.8], fov: 32 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.1 }}
      style={{ width: "100vw", height: "100vh", display: "block" }}
    >
      <color attach="background" args={["#03060c"]} />

      <ambientLight intensity={0.6} />
      <directionalLight position={[5, 4, 5]} intensity={1.4} color="#ffffff" />
      <pointLight position={[-4, -2, 3]} intensity={1.2} color={palette[0]} />
      <pointLight position={[4, -1, 4]} intensity={1.4} color={palette[2]} />
      <pointLight position={[0, 5, -2]} intensity={0.8} color={palette[1]} />

      <Suspense fallback={null}>
        <SceneTilt>
          <PlasmaCore state={state} level={level} />
          <GlassShell level={level} />
        </SceneTilt>
        {/* Eyes outside tilt — always face camera */}
        <Eyes />
        <Environment preset="apartment" environmentIntensity={0.18} />
        <Sparkles
          count={120}
          size={3}
          scale={[5, 5, 5]}
          speed={0.3}
          opacity={0.9}
          color="#ffd592"
        />
      </Suspense>
    </Canvas>
  );
}
