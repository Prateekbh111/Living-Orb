"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CoreState } from "@/lib/stateMachine";

const WS_URL = process.env.NEXT_PUBLIC_VOICE_BACKEND_URL || "ws://127.0.0.1:8765";

function b64encode(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode.apply(
      null,
      Array.from(bytes.subarray(i, i + CHUNK)) as number[],
    );
  }
  return btoa(s);
}

function b64decode(s: string): ArrayBuffer {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

function pcm16ToFloat32(buf: ArrayBuffer): Float32Array {
  const i16 = new Int16Array(buf);
  const f32 = new Float32Array(i16.length);
  for (let i = 0; i < i16.length; i++) f32[i] = i16[i] / 0x8000;
  return f32;
}

type ServerMsg =
  | { type: "audio"; data: string }
  | { type: "transcript_in"; text: string }
  | { type: "transcript_out"; text: string }
  | { type: "turn_complete" }
  | { type: "interrupted" }
  | { type: "error"; message: string };

export function useGeminiLive() {
  const [state, setState] = useState<CoreState>("neutral");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ttsLevel, setTtsLevel] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const playQueueRef = useRef<{ playTime: number }>({ playTime: 0 });
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const ttsAnalyserRef = useRef<AnalyserNode | null>(null);
  const ttsRafRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const phaseRef = useRef<"idle" | "inputting" | "outputting">("idle");
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micRafRef = useRef<number | null>(null);
  const speakingRef = useRef(false);
  const lastVoiceMsRef = useRef(0);
  const noiseFloorRef = useRef(0.005);
  const voiceFramesRef = useRef(0);
  const thinkingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechStartMsRef = useRef(0);
  const transcriptedRef = useRef(false);

  // Minimum spoken duration to count as real speech (rejects noise blips).
  const MIN_UTTERANCE_MS = 600;

  const clearThinkingTimer = () => {
    if (thinkingTimerRef.current) {
      clearTimeout(thinkingTimerRef.current);
      thinkingTimerRef.current = null;
    }
  };

  // Adaptive VAD: gate opens at floor * OPEN_MULT (sustained), closes at floor * CLOSE_MULT.
  // Floor learned via EMA when not speaking. Absolute minimums prevent gate
  // opening in dead silence.
  const VAD_OPEN_MULT = 3.0;
  const VAD_CLOSE_MULT = 1.6;
  const VAD_ABS_FLOOR = 0.035; // never open below this RMS (AGC pumps idle noise)
  const VAD_HANGOVER_MS = 500;
  const VAD_OPEN_FRAMES = 2;

  const schedulePcm = useCallback(
    (pcm: ArrayBuffer, analyser: AnalyserNode, outCtx: AudioContext) => {
      const f32 = pcm16ToFloat32(pcm);
      if (f32.length === 0) return;
      const buf = outCtx.createBuffer(1, f32.length, 24000);
      buf.getChannelData(0).set(f32);
      const src = outCtx.createBufferSource();
      src.buffer = buf;
      src.connect(analyser);
      const now = outCtx.currentTime;
      const start = Math.max(now, playQueueRef.current.playTime);
      src.start(start);
      playQueueRef.current.playTime = start + buf.duration;
      activeSourcesRef.current.add(src);
      src.onended = () => {
        activeSourcesRef.current.delete(src);
      };
    },
    [],
  );

  // Hard-cut playback: stop every queued buffer source immediately. Used on
  // barge-in (local mic activity OR server "interrupted" event).
  const flushPlayback = useCallback(() => {
    const ctx = outputCtxRef.current;
    if (ctx) playQueueRef.current.playTime = ctx.currentTime;
    activeSourcesRef.current.forEach((s) => {
      try {
        s.stop(0);
      } catch {
        // already stopped
      }
    });
    activeSourcesRef.current.clear();
  }, []);

  const bargeIn = useCallback(() => {
    flushPlayback();
    phaseRef.current = "idle";
    clearThinkingTimer();
    setState("listening");
  }, [flushPlayback]);

  const handleServerMsg = useCallback(
    (msg: ServerMsg, analyser: AnalyserNode, outCtx: AudioContext) => {
      switch (msg.type) {
        case "audio":
          schedulePcm(b64decode(msg.data), analyser, outCtx);
          if (phaseRef.current !== "outputting") phaseRef.current = "outputting";
          clearThinkingTimer();
          setState("speaking");
          return;
        case "transcript_in":
          // User transcription arrives during/after speech. Local VAD owns
          // user-side state — don't override thinking with stale listening.
          if (phaseRef.current === "outputting") {
            setTranscript("");
            setReply("");
          }
          transcriptedRef.current = true;
          setTranscript((t) => t + msg.text);
          return;
        case "transcript_out":
          if (phaseRef.current !== "outputting") {
            setReply("");
            phaseRef.current = "outputting";
          }
          clearThinkingTimer();
          setReply((t) => t + msg.text);
          setState("speaking");
          return;
        case "turn_complete":
          phaseRef.current = "idle";
          clearThinkingTimer();
          setState("neutral");
          return;
        case "interrupted":
          flushPlayback();
          phaseRef.current = "idle";
          clearThinkingTimer();
          setState("listening");
          return;
        case "error":
          setError(msg.message);
          return;
      }
    },
    [schedulePcm, flushPlayback],
  );

  const start = useCallback(async () => {
    cancelledRef.current = false;
    setError(null);
    setTranscript("");
    setReply("");
    phaseRef.current = "idle";

    try {
      // Output context @ 24kHz to match TTS.
      const outCtx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = outCtx;
      playQueueRef.current.playTime = outCtx.currentTime;

      const analyser = outCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.connect(outCtx.destination);
      ttsAnalyserRef.current = analyser;
      const ttsBuf = new Float32Array(analyser.fftSize);
      const tickTts = () => {
        if (cancelledRef.current) return;
        analyser.getFloatTimeDomainData(ttsBuf);
        let sum = 0;
        for (let i = 0; i < ttsBuf.length; i++) sum += ttsBuf[i] * ttsBuf[i];
        setTtsLevel(Math.min(1, Math.sqrt(sum / ttsBuf.length) * 6));
        ttsRafRef.current = requestAnimationFrame(tickTts);
      };
      tickTts();

      // Open WS to Python backend
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;
      ws.binaryType = "arraybuffer";

      await new Promise<void>((resolve, reject) => {
        ws.addEventListener("open", () => resolve(), { once: true });
        ws.addEventListener("error", () => reject(new Error(`WS connect failed: ${WS_URL}`)), {
          once: true,
        });
      });

      ws.addEventListener("message", (ev) => {
        if (typeof ev.data !== "string") return;
        try {
          const msg = JSON.parse(ev.data) as ServerMsg;
          handleServerMsg(msg, analyser, outCtx);
        } catch {
          // ignore
        }
      });
      ws.addEventListener("close", () => {
        if (!cancelledRef.current) setError("Backend closed connection");
        setState("neutral");
      });
      ws.addEventListener("error", () => {
        setError("Backend WebSocket error");
      });

      // Mic capture → 16kHz PCM → ws.send
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
          // @ts-expect-error non-standard
          googEchoCancellation: true,
          // @ts-expect-error non-standard
          googNoiseSuppression: true,
          // @ts-expect-error non-standard
          googHighpassFilter: true,
          // @ts-expect-error non-standard
          googAutoGainControl: true,
        },
      });
      micStreamRef.current = stream;
      const inCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inCtx;
      await inCtx.audioWorklet.addModule("/pcm-worklet.js");
      const source = inCtx.createMediaStreamSource(stream);

      // VAD analyser tap on mic source.
      const micAnalyser = inCtx.createAnalyser();
      micAnalyser.fftSize = 1024;
      micAnalyser.smoothingTimeConstant = 0;
      source.connect(micAnalyser);
      micAnalyserRef.current = micAnalyser;
      const micBuf = new Float32Array(micAnalyser.fftSize);

      const tickMic = () => {
        if (cancelledRef.current) return;
        micAnalyser.getFloatTimeDomainData(micBuf);
        let sum = 0;
        for (let i = 0; i < micBuf.length; i++) sum += micBuf[i] * micBuf[i];
        const rms = Math.sqrt(sum / micBuf.length);
        const now = performance.now();

        const openThresh = Math.max(VAD_ABS_FLOOR, noiseFloorRef.current * VAD_OPEN_MULT);
        const closeThresh = Math.max(VAD_ABS_FLOOR * 0.6, noiseFloorRef.current * VAD_CLOSE_MULT);

        if (!speakingRef.current) {
          // Slow EMA of noise floor while gate closed.
          noiseFloorRef.current = noiseFloorRef.current * 0.98 + rms * 0.02;
          if (rms > openThresh) {
            voiceFramesRef.current++;
            if (voiceFramesRef.current >= VAD_OPEN_FRAMES) {
              speakingRef.current = true;
              lastVoiceMsRef.current = now;
              speechStartMsRef.current = now;
              transcriptedRef.current = false;
              clearThinkingTimer();
              // Barge-in: user starts talking while assistant speaking.
              if (phaseRef.current === "outputting") {
                flushPlayback();
                phaseRef.current = "idle";
              }
              // New user turn → clear stale transcripts.
              setTranscript("");
              setReply("");
              setState("listening");
            }
          } else {
            voiceFramesRef.current = 0;
          }
        } else {
          if (rms > closeThresh) {
            lastVoiceMsRef.current = now;
          } else if (now - lastVoiceMsRef.current > VAD_HANGOVER_MS) {
            speakingRef.current = false;
            voiceFramesRef.current = 0;
            const duration = now - speechStartMsRef.current;
            const realSpeech =
              transcriptedRef.current || duration > MIN_UTTERANCE_MS;
            if (phaseRef.current === "idle") {
              if (realSpeech) {
                setState("thinking");
                clearThinkingTimer();
                thinkingTimerRef.current = setTimeout(() => {
                  if (phaseRef.current === "idle" && !speakingRef.current) {
                    setState("neutral");
                  }
                }, 10000);
              } else {
                // Brief noise blip — drop back to neutral.
                setState("neutral");
              }
            }
          }
        }
        micRafRef.current = requestAnimationFrame(tickMic);
      };
      tickMic();

      const node = new AudioWorkletNode(inCtx, "pcm-recorder");
      workletNodeRef.current = node;
      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        // Browser `noiseSuppression` + `echoCancellation` handle noise.
        // Local VAD is UI-only — Gemini's own VAD does turn detection.
        ws.send(JSON.stringify({ type: "audio", data: b64encode(e.data) }));
      };
      source.connect(node);

      setEnabled(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      await stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleServerMsg]);

  const stop = useCallback(async () => {
    cancelledRef.current = true;
    setEnabled(false);
    setState("neutral");
    phaseRef.current = "idle";
    activeSourcesRef.current.forEach((s) => {
      try { s.stop(0); } catch {}
    });
    activeSourcesRef.current.clear();
    if (ttsRafRef.current != null) cancelAnimationFrame(ttsRafRef.current);
    ttsRafRef.current = null;
    if (micRafRef.current != null) cancelAnimationFrame(micRafRef.current);
    micRafRef.current = null;
    speakingRef.current = false;
    voiceFramesRef.current = 0;
    noiseFloorRef.current = 0.005;
    clearThinkingTimer();
    try {
      workletNodeRef.current?.disconnect();
    } catch {}
    workletNodeRef.current = null;
    try {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {}
    micStreamRef.current = null;
    try {
      await inputCtxRef.current?.close();
    } catch {}
    inputCtxRef.current = null;
    try {
      await outputCtxRef.current?.close();
    } catch {}
    outputCtxRef.current = null;
    try {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "end" }));
      }
      wsRef.current?.close();
    } catch {}
    wsRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      void stop();
    };
  }, [stop]);

  return { state, transcript, reply, enabled, error, ttsLevel, start, stop, bargeIn };
}
