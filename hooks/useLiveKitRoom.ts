"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Room,
  RoomEvent,
  RemoteTrack,
  RemoteParticipant,
  Track,
  DataPacket_Kind,
  createAudioAnalyser,
} from "livekit-client";

export interface UseLiveKitRoomOptions {
  room?: string;
  enabled?: boolean;
}

export interface AgentEvent {
  type: string;
  [k: string]: unknown;
}

export type AgentState = "idle" | "listening" | "thinking" | "speaking";

export interface UseLiveKitRoomResult {
  connected: boolean;
  agentPresent: boolean;
  agentState: AgentState;
  audioLevel: number; // 0..1, agent track RMS
  publish: (data: unknown) => Promise<void>;
  events: AgentEvent[];
  error: string | null;
}

export function useLiveKitRoom({ room = "jarvis-hud", enabled = true }: UseLiveKitRoomOptions = {}): UseLiveKitRoomResult {
  const roomRef = useRef<Room | null>(null);
  const [connected, setConnected] = useState(false);
  const [agentPresent, setAgentPresent] = useState(false);
  const [agentState, setAgentState] = useState<AgentState>("idle");
  const [audioLevel, setAudioLevel] = useState(0);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const cleanupAnalyserRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(`/api/livekit-token?room=${encodeURIComponent(room)}`);
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error ?? `token fetch failed: ${res.status}`);
        }
        const { token, url } = await res.json();
        if (cancelled) return;

        const r = new Room({ adaptiveStream: true, dynacast: true });
        roomRef.current = r;

        const isAgent = (p: RemoteParticipant) =>
          p.identity.startsWith("agent") ||
          p.identity.startsWith("AG_") ||
          (typeof p.kind === "number" && p.kind === 2 /* AGENT */);

        const rescanAgents = () => {
          const remotes = Array.from(r.remoteParticipants.values());
          setAgentPresent(remotes.some(isAgent));
        };

        r.on(RoomEvent.Connected, () => {
          setConnected(true);
          rescanAgents();
        });
        r.on(RoomEvent.Disconnected, () => {
          setConnected(false);
          setAgentPresent(false);
          setAgentState("idle");
        });
        r.on(RoomEvent.ParticipantConnected, (p: RemoteParticipant) => {
          if (isAgent(p)) setAgentPresent(true);
        });
        r.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
          if (isAgent(p)) {
            rescanAgents();
            setAgentState("idle");
          }
        });

        r.on(
          RoomEvent.ParticipantAttributesChanged,
          (changed: Record<string, string>, p) => {
            if (!(p instanceof RemoteParticipant)) return;
            if (!isAgent(p)) return;
            const s = changed["lk.agent.state"];
            if (!s) return;
            if (s === "listening" || s === "thinking" || s === "speaking") {
              setAgentState(s);
            } else {
              setAgentState("idle");
            }
          },
        );

        r.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
          if (track.kind === Track.Kind.Audio) {
            const el = track.attach();
            el.style.display = "none";
            document.body.appendChild(el);
            try {
              const { analyser, cleanup } = createAudioAnalyser(track as never);
              cleanupAnalyserRef.current?.();
              cleanupAnalyserRef.current = cleanup;
              const buf = new Uint8Array(analyser.frequencyBinCount);
              const loop = () => {
                if (!roomRef.current) return;
                analyser.getByteTimeDomainData(buf);
                let sum = 0;
                for (let i = 0; i < buf.length; i++) {
                  const v = (buf[i] - 128) / 128;
                  sum += v * v;
                }
                const rms = Math.sqrt(sum / buf.length);
                setAudioLevel(Math.min(1, rms * 3));
                requestAnimationFrame(loop);
              };
              loop();
            } catch (e) {
              console.warn("[livekit] analyser setup failed", e);
            }
          }
        });

        r.on(RoomEvent.DataReceived, (payload: Uint8Array) => {
          try {
            const text = new TextDecoder().decode(payload);
            const evt = JSON.parse(text) as AgentEvent;
            setEvents((prev) => [...prev, evt].slice(-200));
          } catch {
            // non-JSON ignored
          }
        });

        await r.connect(url, token);
        await r.localParticipant.setMicrophoneEnabled(false);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      cancelled = true;
      cleanupAnalyserRef.current?.();
      cleanupAnalyserRef.current = null;
      roomRef.current?.disconnect();
      roomRef.current = null;
    };
  }, [enabled, room]);

  const publish = useCallback(async (data: unknown) => {
    const r = roomRef.current;
    if (!r || r.state !== "connected") return;
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    await r.localParticipant.publishData(bytes, { reliable: false });
  }, []);

  return { connected, agentPresent, agentState, audioLevel, publish, events, error };
}
