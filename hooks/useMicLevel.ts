"use client";
import { useEffect, useRef, useState } from "react";

export interface MicLevelOptions {
  enabled: boolean;
  fftSize?: number;
}

/**
 * Web Audio mic capture → RMS level in [0, 1].
 * Returns { level, ready, error, start, stop }.
 * level is updated via rAF; consumers read from a ref via the snapshot value.
 */
export function useMicLevel({ enabled, fftSize = 1024 }: MicLevelOptions) {
  const [level, setLevel] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AC();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = fftSize;
        analyser.smoothingTimeConstant = 0.7;
        source.connect(analyser);
        ctxRef.current = ctx;
        streamRef.current = stream;
        setReady(true);

        const buf = new Float32Array(analyser.fftSize);
        const tick = () => {
          analyser.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
          const rms = Math.sqrt(sum / buf.length);
          // boost + clamp
          const v = Math.min(1, rms * 4);
          setLevel(v);
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
      }
    })();

    return () => {
      cancelled = true;
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
      streamRef.current = null;
      setReady(false);
    };
  }, [enabled, fftSize]);

  return { level, ready, error };
}
