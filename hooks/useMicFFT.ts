"use client";
import { useEffect, useRef, useState } from "react";

export interface MicFFTOptions {
  enabled: boolean;
  fftSize?: number;
  smoothing?: number;
}

export interface MicFFTHandle {
  bins: Uint8Array;
  binCount: number;
  level: number;
  ready: boolean;
  error: string | null;
  sample: () => number;
}

/**
 * Mic capture with FFT spectrum. Each call to sample() pulls the latest
 * frequency frame into `bins` (Uint8 0..255) and returns RMS level [0,1].
 * Consumers (R3F useFrame) call sample() every frame.
 */
export function useMicFFT({
  enabled,
  fftSize = 1024,
  smoothing = 0.78,
}: MicFFTOptions): MicFFTHandle {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, force] = useState(0);

  const handleRef = useRef<MicFFTHandle>({
    bins: new Uint8Array(fftSize / 2),
    binCount: fftSize / 2,
    level: 0,
    ready: false,
    error: null,
    sample: () => 0,
  });

  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const timeBufRef = useRef<Float32Array | null>(null);

  useEffect(() => {
    handleRef.current.bins = new Uint8Array(fftSize / 2);
    handleRef.current.binCount = fftSize / 2;
  }, [fftSize]);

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
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AC();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = fftSize;
        analyser.smoothingTimeConstant = smoothing;
        source.connect(analyser);
        ctxRef.current = ctx;
        streamRef.current = stream;
        analyserRef.current = analyser;
        timeBufRef.current = new Float32Array(analyser.fftSize);

        handleRef.current.sample = () => {
          const a = analyserRef.current;
          const tBuf = timeBufRef.current;
          if (!a || !tBuf) return 0;
          a.getByteFrequencyData(handleRef.current.bins as Uint8Array<ArrayBuffer>);
          a.getFloatTimeDomainData(tBuf as Float32Array<ArrayBuffer>);
          let sum = 0;
          for (let i = 0; i < tBuf.length; i++) sum += tBuf[i] * tBuf[i];
          const rms = Math.sqrt(sum / tBuf.length);
          const lvl = Math.min(1, rms * 4);
          handleRef.current.level = lvl;
          return lvl;
        };
        handleRef.current.ready = true;
        setReady(true);
        force((n) => n + 1);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        handleRef.current.error = msg;
        setError(msg);
      }
    })();

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
      streamRef.current = null;
      analyserRef.current = null;
      timeBufRef.current = null;
      handleRef.current.ready = false;
      handleRef.current.sample = () => 0;
      handleRef.current.level = 0;
      setReady(false);
    };
  }, [enabled, fftSize, smoothing]);

  // Expose the live ref values. ready/error trigger re-render on changes.
  handleRef.current.ready = ready;
  handleRef.current.error = error;
  return handleRef.current;
}
