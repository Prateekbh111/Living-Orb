"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Room,
  RoomEvent,
  Track,
  type RemoteAudioTrack,
  type RemoteTrack,
  type RemoteTrackPublication,
  type RemoteParticipant,
  type TranscriptionSegment,
  type Participant,
} from "livekit-client";
import type { CoreState } from "@/lib/stateMachine";
import { compileShader, type ParticleFn } from "@/lib/compileShader";

type ConnDetails = {
  serverUrl: string;
  roomName: string;
  participantToken: string;
  participantName: string;
};

export function useLiveKitVoice() {
  const [state, setState] = useState<CoreState>("neutral");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ttsLevel, setTtsLevel] = useState(0);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [dynamicFn, setDynamicFn] = useState<ParticleFn | null>(null);
  const [shaderError, setShaderError] = useState<string | null>(null);

  const roomRef = useRef<Room | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const startingRef = useRef(false);
  const attachedElsRef = useRef<HTMLMediaElement[]>([]);

  const attachLevelMeter = useCallback((track: RemoteAudioTrack) => {
    try {
      const ms = track.mediaStream ?? new MediaStream([track.mediaStreamTrack]);
      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(ms);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      analyserRef.current = analyser;
      const buf = new Float32Array(analyser.fftSize);
      const tick = () => {
        if (cancelledRef.current) return;
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        setTtsLevel(Math.min(1, Math.sqrt(sum / buf.length) * 6));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) {
      console.warn("level meter attach failed", e);
    }
  }, []);

  const start = useCallback(async () => {
    if (startingRef.current || roomRef.current) return;
    startingRef.current = true;
    cancelledRef.current = false;
    setError(null);
    setTranscript("");
    setReply("");

    try {
      const res = await fetch("/api/connection-details", { cache: "no-store" });
      if (!res.ok) throw new Error(`token fetch failed: ${res.status}`);
      const conn: ConnDetails = await res.json();

      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        publishDefaults: { dtx: true, red: true },
      });
      roomRef.current = room;

      room.on(RoomEvent.Disconnected, () => {
        if (!cancelledRef.current) setError("Room disconnected");
        setState("neutral");
        setEnabled(false);
      });

      room.on(
        RoomEvent.TrackSubscribed,
        (track: RemoteTrack, _pub: RemoteTrackPublication, _p: RemoteParticipant) => {
          if (track.kind === Track.Kind.Audio) {
            const audioEl = track.attach();
            audioEl.style.display = "none";
            document.body.appendChild(audioEl);
            attachedElsRef.current.push(audioEl);
            attachLevelMeter(track as RemoteAudioTrack);
          }
        },
      );

      room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        track.detach().forEach((el) => el.remove());
      });

      room.on(
        RoomEvent.TranscriptionReceived,
        (
          segments: TranscriptionSegment[],
          participant?: Participant,
        ) => {
          const isAgent = participant?.identity !== room.localParticipant.identity;
          const text = segments.map((s) => s.text).join("");
          if (isAgent) {
            setReply(text);
          } else {
            setTranscript(text);
          }
        },
      );

      // Map agent state → CoreState. livekit-agents publishes `lk.agent.state`
      // attribute as one of: initializing, listening, thinking, speaking.
      room.on(
        RoomEvent.ParticipantAttributesChanged,
        (changed: Record<string, string>, participant: Participant) => {
          if (participant.identity === room.localParticipant.identity) return;
          const agentState = changed["lk.agent.state"];
          if (!agentState) return;
          if (agentState === "listening") setState("listening");
          else if (agentState === "thinking") setState("thinking");
          else if (agentState === "speaking") setState("speaking");
          else setState("neutral");
        },
      );

      room.on(RoomEvent.DataReceived, (payload: Uint8Array) => {
        try {
          const msg = JSON.parse(new TextDecoder().decode(payload));
          if (msg?.type === "shader" && typeof msg.code === "string") {
            const { fn, error } = compileShader(msg.code);
            if (fn) {
              console.log("[shader] accepted:", msg.description, "\n", msg.code);
              setDynamicFn(() => fn);
              setShaderError(null);
            } else {
              setShaderError(error ?? "compile failed");
              console.warn("[shader] reject:", error, "\ncode:\n", msg.code);
            }
          }
        } catch (e) {
          console.warn("data parse failed", e);
        }
      });

      room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
        const localId = room.localParticipant.identity;
        setUserSpeaking(speakers.some((p) => p.identity === localId));
      });

      await room.connect(conn.serverUrl, conn.participantToken);
      await room.localParticipant.setMicrophoneEnabled(true);

      setEnabled(true);
      setState("listening");
      startingRef.current = false;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      startingRef.current = false;
      await stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachLevelMeter]);

  const stop = useCallback(async () => {
    cancelledRef.current = true;
    startingRef.current = false;
    setEnabled(false);
    setState("neutral");
    setTtsLevel(0);
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    attachedElsRef.current.forEach((el) => el.remove());
    attachedElsRef.current = [];
    try {
      await roomRef.current?.disconnect();
    } catch {}
    roomRef.current = null;
    try {
      await audioCtxRef.current?.close();
    } catch {}
    audioCtxRef.current = null;
    analyserRef.current = null;
  }, []);

  const bargeIn = useCallback(() => {
    setState("listening");
  }, []);

  useEffect(() => {
    return () => {
      void stop();
    };
  }, [stop]);

  return {
    state, transcript, reply, enabled, error, ttsLevel, userSpeaking,
    dynamicFn, shaderError, start, stop, bargeIn,
  };
}
