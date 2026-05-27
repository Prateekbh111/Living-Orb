"use client";
import { motion } from "framer-motion";

const orbits = [
  { r: 74, ry: 30, rot: 20 },
  { r: 74, ry: 30, rot: -20 },
  { r: 74, ry: 30, rot: 90 },
];

const particles = [
  { x: 100, y: 26, color: "#b59cff", dur: 3.5, size: 4, dir: 1 },
  { x: 174, y: 100, color: "#dcc7ff", dur: 5, size: 3, dir: -1 },
  { x: 100, y: 174, color: "#9cf3ff", dur: 6.5, size: 3, dir: 1 },
  { x: 26, y: 100, color: "#b59cff", dur: 4, size: 3.5, dir: -1 },
];

export function StateThinking() {
  return (
    <g>
      <defs>
        <radialGradient id="grad-think" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="50%" stopColor="#b59cff" />
          <stop offset="100%" stopColor="#7c46ff" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* orbital ellipses */}
      {orbits.map((o, i) => (
        <ellipse
          key={i}
          cx="100"
          cy="100"
          rx={o.r}
          ry={o.ry}
          fill="none"
          stroke="#b59cff"
          strokeOpacity="0.22"
          transform={`rotate(${o.rot} 100 100)`}
        />
      ))}

      {/* core */}
      <motion.circle
        cx="100"
        cy="100"
        fill="url(#grad-think)"
        initial={{ r: 20, opacity: 0.8 }}
        animate={{ r: [20, 26, 20], opacity: [0.8, 1, 0.8] }}
        transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
      />

      {/* orbital particles */}
      {particles.map((p, i) => (
        <motion.g
          key={i}
          animate={{ rotate: p.dir === 1 ? 360 : -360 }}
          transition={{ duration: p.dur, repeat: Infinity, ease: "linear" }}
          style={{ transformOrigin: "100px 100px" }}
        >
          <circle cx={p.x} cy={p.y} r={p.size} fill={p.color}>
            <animate
              attributeName="opacity"
              values="0.6;1;0.6"
              dur={`${p.dur / 2}s`}
              repeatCount="indefinite"
            />
          </circle>
        </motion.g>
      ))}
    </g>
  );
}
