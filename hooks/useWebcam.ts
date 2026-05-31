"use client";
import { useEffect, useRef, useState } from "react";

export interface WebcamOptions {
  enabled: boolean;
  width?: number; // sample grid width (downscaled)
  height?: number; // sample grid height
  mirror?: boolean;
}

export interface WebcamHandle {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  ready: boolean;
  error: string | null;
  sample: () => boolean; // returns true if a new frame was drawn
}

/**
 * Mac/web camera capture. Downscales each video frame to a small RGBA buffer
 * the scene can read per-particle.
 */
export function useWebcam({
  enabled,
  width = 192,
  height = 108,
  mirror = true,
}: WebcamOptions): WebcamHandle {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRef = useRef<WebcamHandle>({
    pixels: new Uint8ClampedArray(width * height * 4),
    width,
    height,
    ready: false,
    error: null,
    sample: () => false,
  });

  useEffect(() => {
    handleRef.current.pixels = new Uint8ClampedArray(width * height * 4);
    handleRef.current.width = width;
    handleRef.current.height = height;
  }, [width, height]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let videoEl: HTMLVideoElement | null = null;
    let stream: MediaStream | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let ctx: CanvasRenderingContext2D | null = null;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 360 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        videoEl = document.createElement("video");
        videoEl.srcObject = stream;
        videoEl.muted = true;
        videoEl.playsInline = true;
        await videoEl.play();

        canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("2d context unavailable");

        handleRef.current.sample = () => {
          if (!videoEl || !ctx || !canvas) return false;
          if (videoEl.readyState < 2) return false;
          ctx.save();
          if (mirror) {
            ctx.translate(width, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(videoEl, 0, 0, width, height);
          ctx.restore();
          const img = ctx.getImageData(0, 0, width, height);
          handleRef.current.pixels = img.data;
          return true;
        };
        handleRef.current.ready = true;
        setReady(true);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        handleRef.current.error = msg;
        setError(msg);
      }
    })();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
      if (videoEl) {
        videoEl.srcObject = null;
        videoEl = null;
      }
      canvas = null;
      ctx = null;
      handleRef.current.ready = false;
      handleRef.current.sample = () => false;
      setReady(false);
    };
  }, [enabled, width, height, mirror]);

  handleRef.current.ready = ready;
  handleRef.current.error = error;
  return handleRef.current;
}
