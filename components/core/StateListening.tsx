"use client";
import { motion } from "framer-motion";

export function StateListening({ level }: { level: number }) {
  const lvl = Math.max(0.05, Math.min(1, level));
  const bars = [0, 1, 2, 3, 4, 5, 6];
  return (
    <g>
      <defs>
        <radialGradient id="grad-listen" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#46e7ff" />
          <stop offset="100%" stopColor="#46e7ff" stopOpacity="0" />
        </radialGradient>
      </defs>

      <motion.circle
        cx="100"
        cy="100"
        fill="url(#grad-listen)"
        initial={{ r: 28, opacity: 0.85 }}
        animate={{ r: 28 + lvl * 14, opacity: [0.85, 1, 0.85] }}
        transition={{
          r: { duration: 0.15, ease: "easeOut" },
          opacity: { duration: 1.4, repeat: Infinity, ease: "easeInOut" },
        }}
      />

      {[0, 0.8, 1.6].map((delay) => (
        <motion.circle
          key={delay}
          cx="100"
          cy="100"
          fill="none"
          stroke="#46e7ff"
          strokeWidth="1.5"
          initial={{ r: 85, opacity: 0 }}
          animate={{ r: [85, 30], opacity: [0, 1, 0] }}
          transition={{
            duration: 2.4,
            repeat: Infinity,
            ease: "easeInOut",
            delay,
          }}
        />
      ))}

      <g transform="translate(72 100)">
        {bars.map((i) => {
          const peak = 6 + (i % 3 === 0 ? 22 : i % 2 === 0 ? 16 : 12) + lvl * 18;
          const base = 6 + (i % 3) * 2;
          return (
            <motion.rect
              key={i}
              x={i * 8}
              width={2.4}
              rx={1}
              fill="#fff"
              initial={{ height: base, y: -base / 2 }}
              animate={{
                height: [base, peak, base],
                y: [-base / 2, -peak / 2, -base / 2],
              }}
              transition={{
                duration: 0.9 + (i % 3) * 0.15,
                repeat: Infinity,
                ease: "easeInOut",
                delay: i * 0.07,
              }}
            />
          );
        })}
      </g>
    </g>
  );
}
