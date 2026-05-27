"use client";
import { motion } from "framer-motion";

export function StateSpeaking() {
  const bars = [0, 1, 2, 3, 4, 5, 6];
  return (
    <g>
      <defs>
        <radialGradient id="grad-speak" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="50%" stopColor="#ffd180" />
          <stop offset="100%" stopColor="#ffb547" stopOpacity="0" />
        </radialGradient>
      </defs>

      {[0, 0.6, 1.2].map((delay, i) => (
        <motion.circle
          key={delay}
          cx="100"
          cy="100"
          fill="none"
          stroke={i % 2 === 0 ? "#ffd180" : "#ffb547"}
          strokeWidth={i === 0 ? 2 : i === 1 ? 1.5 : 1}
          initial={{ r: 34, opacity: 0.9 }}
          animate={{ r: [34, 90], opacity: [0.9, 0] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut", delay }}
        />
      ))}

      <motion.circle
        cx="100"
        cy="100"
        fill="url(#grad-speak)"
        initial={{ r: 30 }}
        animate={{ r: [30, 38, 30] }}
        transition={{ duration: 1.0, repeat: Infinity, ease: "easeInOut" }}
      />

      <g transform="translate(76 100)">
        {bars.map((i) => {
          const base = 12 + (i % 3) * 6;
          const peak = base + 18 + (i % 2) * 8;
          return (
            <motion.rect
              key={i}
              x={i * 7}
              width={2.4}
              rx={1.2}
              fill="#fff"
              initial={{ height: base, y: -base / 2 }}
              animate={{
                height: [base, peak, base],
                y: [-base / 2, -peak / 2, -base / 2],
              }}
              transition={{
                duration: 0.55 + (i % 4) * 0.08,
                repeat: Infinity,
                ease: "easeInOut",
              }}
            />
          );
        })}
      </g>
    </g>
  );
}
