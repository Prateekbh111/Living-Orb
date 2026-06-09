import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow ngrok / tunnel hosts to load Next dev assets + HMR.
  allowedDevOrigins: ["*.ngrok-free.app", "*.ngrok.app", "*.ngrok.io"],
  turbopack: {
    root: process.cwd(),
  },
  experimental: {
    preloadEntriesOnStart: false,
    turbopackFileSystemCacheForDev: false,
  },
  onDemandEntries: {
    maxInactiveAge: 30 * 1000,
    pagesBufferLength: 2,
  },
};

export default nextConfig;
