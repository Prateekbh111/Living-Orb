export type CoreState = "neutral" | "listening" | "thinking" | "speaking";

export const stateColor: Record<CoreState, { hue: string; soft: string; deep: string }> = {
  neutral: { hue: "#9cf3ff", soft: "#e8f3ff", deep: "#46e7ff" },
  listening: { hue: "#46e7ff", soft: "#9cf3ff", deep: "#1aaedb" },
  thinking: { hue: "#b59cff", soft: "#dcc7ff", deep: "#7c46ff" },
  speaking: { hue: "#ffb547", soft: "#ffd592", deep: "#e08a1f" },
};

export const stateLabel: Record<CoreState, string> = {
  neutral: "NEUTRAL // READY",
  listening: "LISTENING",
  thinking: "THINKING",
  speaking: "SPEAKING",
};
