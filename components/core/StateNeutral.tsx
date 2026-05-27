"use client";
import { motion } from "framer-motion";

export function StateNeutral() {
  return (
    <g>
      <defs>
        <radialGradient id="grad-neutral" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="45%" stopColor="#9cf3ff" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#46e7ff" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* slow rotating dashed outer ring */}
      <motion.g
        animate={{ rotate: 360 }}
        transition={{ duration: 24, repeat: Infinity, ease: "linear" }}
        style={{ transformOrigin: "100px 100px" }}
      >
        <circle
          cx="100"
          cy="100"
          r="82"
          fill="none"
          stroke="#46e7ff"
          strokeOpacity="0.35"
          strokeWidth="1"
          strokeDasharray="2 6"
        />
      </motion.g>

      {/* tick marks at cardinals */}
      <g stroke="#9cf3ff" strokeOpacity="0.4" strokeWidth="1">
        <line x1="100" y1="10" x2="100" y2="18" />
        <line x1="100" y1="182" x2="100" y2="190" />
        <line x1="10" y1="100" x2="18" y2="100" />
        <line x1="182" y1="100" x2="190" y2="100" />
      </g>

      {/* breathing core */}
      <motion.circle
        cx="100"
        cy="100"
        fill="url(#grad-neutral)"
        initial={{ r: 38, opacity: 0.85 }}
        animate={{ r: [38, 46, 38], opacity: [0.85, 1, 0.85] }}
        transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.circle
        cx="100"
        cy="100"
        fill="none"
        stroke="#9cf3ff"
        strokeOpacity="0.55"
        strokeWidth="1"
        initial={{ r: 38 }}
        animate={{ r: [38, 46, 38] }}
        transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}
      />
      <circle cx="100" cy="100" r="3" fill="#fff" />
    </g>
  );
}
