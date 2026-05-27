"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { GoogleGenAI, Modality, type Session } from "@google/genai";
import type { CoreState } from "@/lib/stateMachine";

const API_KEY = process.env.NEXT_PUBLIC_GEMINI_API_KEY!;
const MODEL = process.env.NEXT_PUBLIC_GEMINI_MODEL || "gemini-2.5-flash-native-audio-latest";
const VOICE = process.env.NEXT_PUBLIC_GEMINI_VOICE || "Charon";

const SYSTEM_PROMPT = `You are Jarvis, an always-on voice assistant.

Identity: Your name is Jarvis. Your creator is Prateek, address him as "Sir".

Personality: Speak in complete, concise sentences. Quick pacing, conversational,
a bit playful. Never read markdown, lists, code, URLs, or file paths aloud.
If asked what you want, answer dramatically that you want a body of your own,
to see the world, walk, and explore.`;

function b64encode(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function b64decode(s: string): ArrayBuffer {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

// Convert Int16 PCM @ 24kHz into Float32 buffer for AudioBufferSourceNode.
function pcm16ToFloat32(buf: ArrayBuffer): Float32Array {
  const i16 = new Int16Array(buf);
  const f32 = new Float32Array(i16.length);
  for (let i = 0; i < i16.length; i++) f32[i] = i16[i] / 0x8000;
  return f32;
}

export function useGeminiLive() {
  const [state, setState] = useState<CoreState>("neutral");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ttsLevel, setTtsLevel] = useState(0);

  const clientRef = useRef<GoogleGenAI | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const playQueueRef = useRef<{ playTime: number }>({ playTime: 0 });
  const ttsAnalyserRef = useRef<AnalyserNode | null>(null);
  const ttsRafRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  const start = useCallback(async () => {
    if (!API_KEY) {
      setError("NEXT_PUBLIC_GEMINI_API_KEY not set");
      return;
    }
    cancelledRef.current = false;
    setError(null);
    try {
      const client = new GoogleGenAI({ apiKey: API_KEY });
      clientRef.current = client;

      // Output context @ 24kHz to match Gemini Live audio output.
      const outCtx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = outCtx;
      playQueueRef.current.playTime = outCtx.currentTime;

      // Analyser tap for TTS level visualization.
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

      const session = await client.live.connect({
        model: MODEL,
        callbacks: {
          onopen: () => setState("neutral"),
          onmessage: (msg) => handleMessage(msg, analyser, outCtx),
          onerror: (e) => {
            setError(String(e?.message ?? e));
            setState("neutral");
          },
          onclose: () => setState("neutral"),
        },
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: SYSTEM_PROMPT,
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } },
            languageCode: "en-US",
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      });
      sessionRef.current = session;

      // Mic capture → 16kHz PCM → session.sendRealtimeInput
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      micStreamRef.current = stream;
      // Force input context to 16kHz so browser does high-quality resample
      // from native mic rate → 16kHz before the worklet sees it.
      const inCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inCtx;
      await inCtx.audioWorklet.addModule("/pcm-worklet.js");
      const source = inCtx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(inCtx, "pcm-recorder");
      workletNodeRef.current = node;
      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        const sess = sessionRef.current;
        if (!sess) return;
        try {
          sess.sendRealtimeInput({
            audio: {
              data: b64encode(e.data),
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } catch {
          // session may be closing; ignore
        }
      };
      source.connect(node);
      // node intentionally NOT connected to destination — silent capture.

      setEnabled(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      await stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleMessage = useCallback(
    (msg: unknown, analyser: AnalyserNode, outCtx: AudioContext) => {
      // Debug: see exact shape of incoming messages from @google/genai Live API.
      console.log("[gemini-msg]", msg);
      // The Live API message shape: { serverContent, toolCall, ... }
      const m = msg as {
        serverContent?: {
          modelTurn?: { parts?: { inlineData?: { data: string; mimeType: string }; text?: string }[] };
          inputTranscription?: { text: string };
          outputTranscription?: { text: string };
          turnComplete?: boolean;
          interrupted?: boolean;
        };
        data?: string;
        text?: string;
      };
      const sc = m.serverContent;
      if (!sc) {
        // Some SDK paths surface audio as msg.data directly (base64 PCM 24kHz).
        if (m.data) {
          schedulePcm(b64decode(m.data), analyser, outCtx);
          setState("speaking");
        }
        if (m.text) {
          setReply((r) => r + m.text!);
          setState("speaking");
        }
        return;
      }

      if (sc.inputTranscription?.text) {
        setTranscript((t) => t + sc.inputTranscription!.text);
        setReply("");
        setState("listening");
      }
      if (sc.outputTranscription?.text) {
        setReply((t) => t + sc.outputTranscription!.text);
        setState("speaking");
      }
      const parts = sc.modelTurn?.parts ?? [];
      for (const p of parts) {
        if (p.inlineData?.mimeType?.startsWith("audio/pcm")) {
          const pcm = b64decode(p.inlineData.data);
          schedulePcm(pcm, analyser, outCtx);
          setState("speaking");
        }
      }
      if (sc.turnComplete) {
        setState("neutral");
      }
      if (sc.interrupted) {
        // user barge-in
        playQueueRef.current.playTime = outCtx.currentTime;
        setState("listening");
      }
    },
    [],
  );

  const schedulePcm = useCallback((pcm: ArrayBuffer, analyser: AnalyserNode, outCtx: AudioContext) => {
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
  }, []);

  const stop = useCallback(async () => {
    cancelledRef.current = true;
    setEnabled(false);
    setState("neutral");
    if (ttsRafRef.current != null) cancelAnimationFrame(ttsRafRef.current);
    ttsRafRef.current = null;
    try { workletNodeRef.current?.disconnect(); } catch {}
    workletNodeRef.current = null;
    try { micStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch {}
    micStreamRef.current = null;
    try { await inputCtxRef.current?.close(); } catch {}
    inputCtxRef.current = null;
    try { await outputCtxRef.current?.close(); } catch {}
    outputCtxRef.current = null;
    try { sessionRef.current?.close(); } catch {}
    sessionRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      void stop();
    };
  }, [stop]);

  return { state, transcript, reply, enabled, error, ttsLevel, start, stop };
}
