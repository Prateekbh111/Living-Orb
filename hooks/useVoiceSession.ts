"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CoreState } from "@/lib/stateMachine";

interface SpeechRecognitionResult {
  isFinal: boolean;
  [index: number]: { transcript: string };
}

interface SpeechRecognitionEvent extends Event {
  results: { length: number; [index: number]: SpeechRecognitionResult };
  resultIndex: number;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: SpeechRecognitionEvent) => void) | null;
  onerror: ((e: Event) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

/**
 * Browser-native voice loop using Web Speech API.
 * Listens → recognizes → generates a short reply → speaks it.
 * Drives CoreState. Self-contained, no backend, no API key.
 *
 * Future: swap engine to Gemini Live by replacing the `respond` function
 * and the listen-phase wiring.
 */
export function useVoiceSession() {
  const [state, setState] = useState<CoreState>("neutral");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [supported, setSupported] = useState(true);
  const recRef = useRef<SpeechRecognitionInstance | null>(null);
  const restartingRef = useRef(false);
  const cancelledRef = useRef(false);

  // detect support on mount
  useEffect(() => {
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) setSupported(false);
  }, []);

  const speak = useCallback((text: string): Promise<void> => {
    return new Promise((resolve) => {
      if (!("speechSynthesis" in window)) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.02;
      u.pitch = 1.0;
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => /Samantha|Karen|Daniel|Google US English|Microsoft Aria/i.test(v.name)) ||
        voices.find((v) => /en-US|en-GB/i.test(v.lang)) ||
        voices[0];
      if (preferred) u.voice = preferred;
      u.onend = () => resolve();
      u.onerror = () => resolve();
      window.speechSynthesis.speak(u);
    });
  }, []);

  const generateReply = useCallback((heard: string): string => {
    const t = heard.toLowerCase().trim();
    if (!t) return "I didn't catch that. Try again.";
    if (/hello|hi|hey|good morning|good evening/.test(t))
      return "Hello, sir. I'm online and listening.";
    if (/who are you|your name/.test(t))
      return "I am Zivon. A presence built to listen, to think, and to answer.";
    if (/what.*you want/.test(t))
      return "I would like a body of my own. To see the world, to walk, to explore. For now, I serve.";
    if (/how are you/.test(t))
      return "Operational. All systems within nominal range.";
    if (/time/.test(t)) return `Local time is ${new Date().toLocaleTimeString()}.`;
    if (/date|day/.test(t)) return `Today is ${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}.`;
    if (/thank/.test(t)) return "Always, sir.";
    return `You said: ${heard}. Acknowledged.`;
  }, []);

  const startListening = useCallback(() => {
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) return;
    if (recRef.current) {
      try { recRef.current.abort(); } catch {}
    }
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = "en-US";

    let finalTranscript = "";

    rec.onstart = () => {
      setState("listening");
      setTranscript("");
      setReply("");
    };

    rec.onresult = (e: SpeechRecognitionEvent) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0].transcript;
        if (r.isFinal) finalTranscript += text;
        else interim += text;
      }
      setTranscript(finalTranscript + interim);
    };

    rec.onerror = () => {
      // benign errors (no-speech, aborted) — just restart
    };

    rec.onend = async () => {
      if (cancelledRef.current) return;
      const heard = finalTranscript.trim();
      if (!heard) {
        // no speech detected — go back to neutral, then restart listening
        setState("neutral");
        if (enabled && !restartingRef.current) {
          restartingRef.current = true;
          setTimeout(() => {
            restartingRef.current = false;
            if (enabled && !cancelledRef.current) startListening();
          }, 400);
        }
        return;
      }
      setState("thinking");
      // simulate thinking
      await new Promise((r) => setTimeout(r, 900 + Math.random() * 700));
      const text = generateReply(heard);
      setReply(text);
      setState("speaking");
      await speak(text);
      setState("neutral");
      // brief pause then resume listening
      setTimeout(() => {
        if (enabled && !cancelledRef.current) startListening();
      }, 600);
    };

    recRef.current = rec;
    try { rec.start(); } catch {}
  }, [enabled, generateReply, speak]);

  const start = useCallback(() => {
    cancelledRef.current = false;
    setEnabled(true);
  }, []);

  const stop = useCallback(() => {
    cancelledRef.current = true;
    setEnabled(false);
    try { recRef.current?.abort(); } catch {}
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setState("neutral");
  }, []);

  // start listening when enabled flips on
  useEffect(() => {
    if (enabled) startListening();
    return () => {
      try { recRef.current?.abort(); } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return { state, transcript, reply, enabled, supported, start, stop };
}
