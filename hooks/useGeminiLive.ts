"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  type LiveServerMessage,
  type Session,
} from "@google/genai";
import type { CoreState } from "@/lib/stateMachine";

// Half-cascade Live model — lowest latency (~500ms TTFB). No thinking step.
const MODEL = "gemini-3.1-flash-live-preview";

const SYSTEM_INSTRUCTION =
  "You are JARVIS, calm and articulate. Respond in short, natural spoken sentences (under 3). " +
  "Subtle wit, polite, address as 'sir' sparingly. No markdown. " +
  "When the user asks about app metrics or KPIs (e.g. MAU, retention, paid users), " +
  "you MUST call the provided tools (get_metric / list_metrics) to fetch the real value " +
  "before answering — never guess numbers. When you state a metric out loud, ALSO call " +
  "focus_metric to highlight the card on screen.";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ToolFn = (args: Record<string, unknown>) => Promise<unknown> | unknown;

export interface UseGeminiLiveOptions {
  /** When false, disable server-side VAD (use manual activity events from client). Default true. */
  serverVad?: boolean;
  /** Function-calling tool declarations (Gemini schema). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  toolDeclarations?: any[];
  /** Tool dispatch table: maps function name to implementation. */
  tools?: Record<string, ToolFn>;
}

export function useGeminiLive(opts: UseGeminiLiveOptions = {}) {
  const { serverVad = true, toolDeclarations, tools } = opts;
  const serverVadRef = useRef(serverVad);
  useEffect(() => {
    serverVadRef.current = serverVad;
  }, [serverVad]);
  // Keep latest tool implementations + declarations in refs so the session
  // callbacks always see the current closures (tools can reference live state).
  const toolDeclsRef = useRef(toolDeclarations);
  const toolsRef = useRef(tools);
  useEffect(() => {
    toolDeclsRef.current = toolDeclarations;
  }, [toolDeclarations]);
  useEffect(() => {
    toolsRef.current = tools;
  }, [tools]);
  const [state, setState] = useState<CoreState>("neutral");
  const [enabled, setEnabled] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ttsLevel, setTtsLevel] = useState(0);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");

  const sessionRef = useRef<Session | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const inputNodeRef = useRef<AudioWorkletNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const playHeadRef = useRef(0);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const ttsRafRef = useRef<number | null>(null);
  const resumeHandleRef = useRef<string | null>(null);
  const reconnectingRef = useRef(false);
  const wantOpenRef = useRef(false);

  // Hysteresis on userSpeaking:
  //   - peak > TRIGGER (2500) → flip to true immediately
  //   - peak < RELEASE (1000) → only flip to false after HANGOVER (350ms)
  // Prevents flicker during inter-word pauses.
  const lastLoudAtRef = useRef<number>(0);
  const userSpeakingRef = useRef<boolean>(false);
  // Timestamp of the rising edge — used to ignore short noise blips when
  // deciding whether to schedule the "thinking" derivation.
  const speakStartAtRef = useRef<number>(0);
  const thinkingTimerRef = useRef<number | null>(null);

  const tickTtsLevel = useCallback(() => {
    const a = analyserRef.current;
    if (!a) return;
    const buf = new Uint8Array(a.frequencyBinCount);
    a.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / buf.length);
    setTtsLevel(Math.min(1, rms * 3));
    ttsRafRef.current = requestAnimationFrame(tickTtsLevel);
  }, []);

  const playPCM = useCallback((b64: string) => {
    const ctx = outputCtxRef.current;
    const analyser = analyserRef.current;
    if (!ctx || !analyser) return;
    if (thinkingTimerRef.current) {
      window.clearTimeout(thinkingTimerRef.current);
      thinkingTimerRef.current = null;
    }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const pcm = new Int16Array(bytes.buffer);
    const f32 = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) f32[i] = pcm[i] / 0x8000;

    const buffer = ctx.createBuffer(1, f32.length, 24000);
    buffer.copyToChannel(f32, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(analyser);
    const startAt = Math.max(ctx.currentTime, playHeadRef.current);
    src.start(startAt);
    playHeadRef.current = startAt + buffer.duration;
    setState("speaking");
  }, []);

  const handleMsg = useCallback(
    (msg: LiveServerMessage) => {
      const update = (msg as { sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean } })
        .sessionResumptionUpdate;
      if (update?.resumable && update.newHandle) {
        resumeHandleRef.current = update.newHandle;
      }
      const goAway = (msg as { goAway?: { timeLeft?: string } }).goAway;
      if (goAway) {
        console.warn("[gemini-live] goAway", goAway.timeLeft);
      }

      // Function calling — dispatch tool calls to client implementations.
      const toolCall = (msg as { toolCall?: { functionCalls?: Array<{ id?: string; name?: string; args?: Record<string, unknown> }> } }).toolCall;
      if (toolCall?.functionCalls?.length) {
        void (async () => {
          const responses = [];
          for (const fc of toolCall.functionCalls ?? []) {
            const fn = fc.name && toolsRef.current?.[fc.name];
            let response: unknown = { ok: false, error: "tool not registered" };
            if (fn) {
              try {
                response = await fn(fc.args ?? {});
              } catch (e) {
                response = { ok: false, error: e instanceof Error ? e.message : String(e) };
              }
            }
            responses.push({
              id: fc.id,
              name: fc.name,
              response: { result: response },
            });
          }
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (sessionRef.current as any)?.sendToolResponse({ functionResponses: responses });
          } catch (e) {
            console.warn("[gemini-live] sendToolResponse failed", e);
          }
        })();
      }
      const parts = msg.serverContent?.modelTurn?.parts ?? [];
      for (const p of parts) {
        if ((p as { thought?: boolean }).thought) continue; // skip CoT
        const inline = p.inlineData;
        if (inline?.data && inline.mimeType?.startsWith("audio/")) {
          playPCM(inline.data);
        }
        if (p.text) setReply((r) => r + p.text);
      }
      const inT = msg.serverContent?.inputTranscription?.text;
      if (inT) setTranscript((t) => t + inT);
      if (msg.serverContent?.turnComplete) {
        const ctx = outputCtxRef.current;
        const remaining = ctx ? Math.max(0, playHeadRef.current - ctx.currentTime) : 0;
        setTimeout(() => setState("listening"), remaining * 1000 + 50);
      }
      if (msg.serverContent?.interrupted) {
        playHeadRef.current = 0;
        setState("listening");
      }
    },
    [playPCM],
  );

  const openSession = useCallback(async () => {
    const r = await fetch("/api/gemini-token");
    if (!r.ok) throw new Error(`token fetch ${r.status}`);
    const { token } = await r.json();

    const ai = new GoogleGenAI({ apiKey: token, apiVersion: "v1alpha" });

    const session = await ai.live.connect({
      model: MODEL,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: SYSTEM_INSTRUCTION,
        sessionResumption: resumeHandleRef.current
          ? { handle: resumeHandleRef.current }
          : {},
        contextWindowCompression: { slidingWindow: {} },
        // Used to surface "thinking" state in server-VAD mode — see handleMsg.
        inputAudioTranscription: {},
        // Gemini 3.1: thinkingLevel replaces thinkingBudget. HIGH = max reasoning.
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        // Server-side VAD is on by default. When user disables it, send
        // automaticActivityDetection.disabled=true; client then drives turns
        // via activityStart/activityEnd from local VAD.
        realtimeInputConfig: serverVadRef.current
          ? undefined
          : { automaticActivityDetection: { disabled: true } },
        tools: toolDeclsRef.current?.length
          ? [{ functionDeclarations: toolDeclsRef.current }]
          : undefined,
      },
      callbacks: {
        onopen: () => {
          setEnabled(true);
          setConnecting(false);
          setState("listening");
          reconnectingRef.current = false;
        },
        onmessage: handleMsg,
        onerror: (e: ErrorEvent) => {
          console.warn("[gemini-live] error", e);
          setError(e.message || "live error");
          setConnecting(false);
        },
        onclose: (e: CloseEvent) => {
          console.warn("[gemini-live] close", e.code, e.reason);
          sessionRef.current = null;
          setEnabled(false);
          if (wantOpenRef.current && !reconnectingRef.current) {
            reconnectingRef.current = true;
            setState("neutral");
            setTimeout(() => {
              if (wantOpenRef.current) {
                void openSession().catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }
            }, 500);
          } else {
            setState("neutral");
            if (e.code !== 1000) setError(`closed: ${e.code} ${e.reason}`);
          }
        },
      },
    });
    sessionRef.current = session;
  }, [handleMsg]);

  const start = useCallback(async () => {
    if (sessionRef.current) return;
    setError(null);
    setReply("");
    setTranscript("");
    setConnecting(true);
    wantOpenRef.current = true;
    resumeHandleRef.current = null;
    try {
      const outCtx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = outCtx;
      const analyser = outCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.connect(outCtx.destination);
      analyserRef.current = analyser;
      ttsRafRef.current = requestAnimationFrame(tickTtsLevel);

      await openSession();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      micStreamRef.current = stream;
      const inCtx = new AudioContext({ sampleRate: 48000 });
      inputCtxRef.current = inCtx;
      await inCtx.audioWorklet.addModule("/pcm-recorder-worklet.js");
      const src = inCtx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(inCtx, "pcm-recorder");
      inputNodeRef.current = node;
      node.port.onmessage = (ev: MessageEvent<ArrayBuffer>) => {
        const bytes = new Uint8Array(ev.data);
        let bin = "";
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        const b64 = btoa(bin);
        try {
          sessionRef.current?.sendRealtimeInput({
            audio: { data: b64, mimeType: "audio/pcm;rate=16000" },
          });
        } catch {
          // session closed
        }
        let peak = 0;
        for (let i = 0; i < bytes.length; i += 2) {
          const v = ((bytes[i] | (bytes[i + 1] << 8)) << 16) >> 16;
          const a = Math.abs(v);
          if (a > peak) peak = a;
        }
        const TRIGGER = 4000;       // higher: ignore typing/clicks/HVAC
        const RELEASE = 1500;
        const HANGOVER_MS = 350;
        const MIN_SPEECH_MS = 300;  // sustained speech needed before
                                    // we trust the userSpeaking flip and
                                    // schedule the thinking derivation
        const now = performance.now();
        if (peak > TRIGGER) {
          lastLoudAtRef.current = now;
          if (!userSpeakingRef.current) {
            userSpeakingRef.current = true;
            speakStartAtRef.current = now;
            setUserSpeaking(true);
            if (!serverVadRef.current) {
              try {
                sessionRef.current?.sendRealtimeInput({ activityStart: {} });
              } catch {}
            }
          }
        } else if (peak < RELEASE) {
          if (
            userSpeakingRef.current &&
            now - lastLoudAtRef.current >= HANGOVER_MS
          ) {
            const speechDuration = now - speakStartAtRef.current;
            userSpeakingRef.current = false;
            setUserSpeaking(false);
            if (!serverVadRef.current) {
              try {
                sessionRef.current?.sendRealtimeInput({ activityEnd: {} });
              } catch {}
            }
            // No thinking derivation — Gemini Live emits no real thinking
            // signal. Manual override via forceState() if you want it.
            void speechDuration;
          }
        }
      };
      src.connect(node);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setEnabled(false);
      setConnecting(false);
    }
  }, [handleMsg, tickTtsLevel]);

  const stop = useCallback(async () => {
    wantOpenRef.current = false;
    if (thinkingTimerRef.current) {
      window.clearTimeout(thinkingTimerRef.current);
      thinkingTimerRef.current = null;
    }
    resumeHandleRef.current = null;
    setConnecting(false);
    try {
      sessionRef.current?.close();
    } catch {}
    sessionRef.current = null;
    inputNodeRef.current?.disconnect();
    inputNodeRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    await inputCtxRef.current?.close().catch(() => {});
    inputCtxRef.current = null;
    if (ttsRafRef.current) cancelAnimationFrame(ttsRafRef.current);
    ttsRafRef.current = null;
    await outputCtxRef.current?.close().catch(() => {});
    outputCtxRef.current = null;
    analyserRef.current = null;
    playHeadRef.current = 0;
    setEnabled(false);
    setState("neutral");
    setUserSpeaking(false);
    setTtsLevel(0);
  }, []);

  const bargeIn = useCallback(() => setState("listening"), []);

  // Direct setter so dev panel buttons can force a state.
  const forceState = useCallback((s: CoreState) => setState(s), []);

  useEffect(() => {
    return () => {
      void stop();
    };
  }, [stop]);

  return {
    state,
    transcript,
    reply,
    enabled,
    connecting,
    error,
    ttsLevel,
    userSpeaking,
    dynamicFn: null as null,
    shaderError: null as string | null,
    start,
    stop,
    bargeIn,
    forceState,
  };
}
