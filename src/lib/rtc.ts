// Real-time media for the AI interview room via LiveKit (WebRTC SFU).
// The candidate publishes the camera + microphone tracks captured during device setup; HR can watch live.
// Tokens come from our own API (/api/interviews/:id/rtc) — no LiveKit secret ever reaches the browser.

import { ConnectionQuality, DisconnectReason, Room, RoomEvent, Track } from "livekit-client";
import type { Quality } from "./media";

export type RtcHandle = {
  room: Room;
  /** Swap in a new camera/mic track after a device switch (no renegotiation needed). */
  replace: (track: MediaStreamTrack) => Promise<void>;
  /** Mute/unmute what the hiring team receives. */
  setEnabled: (kind: "audio" | "video", enabled: boolean) => Promise<void>;
  close: () => Promise<void>;
};

type Callbacks = {
  onQuality?: (q: Quality) => void;
  onReconnecting?: () => void;
  onReconnected?: () => void;
  /** Lost the media connection for good (not a deliberate close). */
  onDropped?: (reason: string) => void;
};

const QUALITY: Record<ConnectionQuality, Quality | null> = {
  [ConnectionQuality.Excellent]: "excellent",
  [ConnectionQuality.Good]: "good",
  [ConnectionQuality.Poor]: "poor",
  [ConnectionQuality.Lost]: "offline",
  [ConnectionQuality.Unknown]: null,
};

const source = (t: MediaStreamTrack) => (t.kind === "video" ? Track.Source.Camera : Track.Source.Microphone);

/**
 * Connects to the interview's LiveKit room and publishes the given tracks.
 * Returns null when LiveKit isn't configured on the server (the interview still runs without media relay).
 */
export async function joinRtc(interviewId: string, sessionToken: string, stream: MediaStream, cb: Callbacks = {}): Promise<RtcHandle | null> {
  const res = await fetch(`/api/interviews/${interviewId}/rtc`, { method: "POST", headers: { "x-session-token": sessionToken } });
  const cfg = (await res.json()) as { enabled?: boolean; url?: string; token?: string; error?: string };
  if (!res.ok) throw new Error(cfg.error ?? "Could not get a media token.");
  if (!cfg.enabled || !cfg.url || !cfg.token) return null;

  const room = new Room({ adaptiveStream: false, dynacast: true, disconnectOnPageLeave: true });
  let closing = false;

  room.on(RoomEvent.ConnectionQualityChanged, (q, participant) => {
    if (participant.identity !== room.localParticipant.identity) return;
    const mapped = QUALITY[q];
    if (mapped) cb.onQuality?.(mapped);
  });
  room.on(RoomEvent.Reconnecting, () => cb.onReconnecting?.());
  room.on(RoomEvent.Reconnected, () => cb.onReconnected?.());
  room.on(RoomEvent.Disconnected, (reason) => {
    if (closing || reason === DisconnectReason.CLIENT_INITIATED) return;
    cb.onDropped?.(reason !== undefined ? DisconnectReason[reason] : "unknown");
  });

  await room.connect(cfg.url, cfg.token);

  for (const t of stream.getTracks()) {
    if (t.readyState !== "live") continue;
    // We own the MediaStreamTrack (captured in device setup); LiveKit only sends it.
    await room.localParticipant.publishTrack(t, { source: source(t), name: t.kind === "video" ? "camera" : "microphone", simulcast: t.kind === "video" });
  }

  return {
    room,
    async replace(track) {
      const pub = room.localParticipant.getTrackPublication(source(track));
      if (pub?.track) await pub.track.replaceTrack(track, true);
      else await room.localParticipant.publishTrack(track, { source: source(track) });
    },
    async setEnabled(kind, enabled) {
      const pub = room.localParticipant.getTrackPublication(kind === "video" ? Track.Source.Camera : Track.Source.Microphone);
      if (!pub) return;
      if (enabled) await pub.unmute();
      else await pub.mute();
    },
    async close() {
      closing = true;
      await room.disconnect(false); // tracks are stopped by the room page itself
    },
  };
}
