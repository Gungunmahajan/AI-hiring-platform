"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ConnectionQuality, Room, RoomEvent, Track } from "livekit-client";
import { EVENT_LABEL, type Interview } from "@/lib/interviewTypes";

type Conn = "connecting" | "waiting" | "live" | "left" | "disabled" | "error";

// HR live monitoring: joins the candidate's LiveKit room as a hidden, subscribe-only observer.
export function LiveViewer({ id }: { id: string }) {
  const [conn, setConn] = useState<Conn>("connecting");
  const [hasVideo, setHasVideo] = useState(false);
  const [micLive, setMicLive] = useState(false);
  const [quality, setQuality] = useState<string>("");
  const [needsAudioClick, setNeedsAudioClick] = useState(false);
  const [iv, setIv] = useState<Omit<Interview, "sessionToken" | "accessCode"> | null>(null);
  const videoEl = useRef<HTMLVideoElement | null>(null);
  const audioEl = useRef<HTMLAudioElement | null>(null);
  const roomRef = useRef<Room | null>(null);

  // Media
  useEffect(() => {
    let cancelled = false;
    const room = new Room({ adaptiveStream: true });
    roomRef.current = room;

    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Video && videoEl.current) {
        track.attach(videoEl.current);
        setHasVideo(true);
      }
      if (track.kind === Track.Kind.Audio && audioEl.current) {
        track.attach(audioEl.current);
        setMicLive(true);
      }
      setConn("live");
    });
    room.on(RoomEvent.TrackUnsubscribed, (track) => {
      track.detach();
      if (track.kind === Track.Kind.Video) setHasVideo(false);
      if (track.kind === Track.Kind.Audio) setMicLive(false);
    });
    room.on(RoomEvent.TrackMuted, (pub) => {
      if (pub.kind === Track.Kind.Video) setHasVideo(false);
      if (pub.kind === Track.Kind.Audio) setMicLive(false);
    });
    room.on(RoomEvent.TrackUnmuted, (pub) => {
      if (pub.kind === Track.Kind.Video) setHasVideo(true);
      if (pub.kind === Track.Kind.Audio) setMicLive(true);
    });
    room.on(RoomEvent.ParticipantConnected, () => setConn("live"));
    room.on(RoomEvent.ParticipantDisconnected, () => {
      setConn("left");
      setHasVideo(false);
      setMicLive(false);
    });
    room.on(RoomEvent.ConnectionQualityChanged, (q, p) => {
      if (p.identity !== room.localParticipant.identity) setQuality(q === ConnectionQuality.Unknown ? "" : q);
    });
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedsAudioClick(!room.canPlaybackAudio));

    (async () => {
      try {
        const r = await fetch(`/api/interviews/${id}/watch`, { cache: "no-store" });
        const d = await r.json();
        if (cancelled) return;
        if (!r.ok) throw new Error(d.error);
        if (!d.enabled) return setConn("disabled");
        await room.connect(d.url, d.token);
        if (cancelled) return room.disconnect();
        setConn(room.remoteParticipants.size ? "live" : "waiting");
        setNeedsAudioClick(!room.canPlaybackAudio);
      } catch {
        if (!cancelled) setConn("error");
      }
    })();

    return () => {
      cancelled = true;
      room.disconnect();
    };
  }, [id]);

  // Interview progress (question, answers, warnings)
  useEffect(() => {
    let stop = false;
    const load = async () => {
      const r = await fetch(`/api/interviews/${id}?full=1`, { cache: "no-store" }).catch(() => null);
      if (r?.ok && !stop) setIv(await r.json());
    };
    load();
    const t = setInterval(load, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [id]);

  const q = iv?.questions[iv.currentIndex];
  const statusText: Record<Conn, string> = {
    connecting: "Connecting to the live room…",
    waiting: "Waiting for the candidate to join the video link…",
    live: "Live",
    left: "Candidate left the video link",
    disabled: "Live video isn't configured. Add LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET to .env.local.",
    error: "Couldn't connect to the live room.",
  };

  return (
    <div className="min-h-screen bg-[#0b1526] p-4 text-white sm:p-6">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link href={`/hr/interviews/${id}`} className="text-sm text-blue-300 hover:underline">← Report</Link>
            <h1 className="mt-1 text-2xl font-bold">{iv ? `${iv.candidateName} — ${iv.jobTitle}` : "Live interview"}</h1>
          </div>
          <div className="flex items-center gap-2 text-sm">
            {iv && <span className="rounded-full bg-white/10 px-3 py-1 capitalize">{iv.status.replace("_", " ")}</span>}
            {iv && <span className={`rounded-full px-3 py-1 font-semibold ${iv.warnings ? "bg-amber-400 text-slate-900" : "bg-white/10"}`}>Warnings {iv.warnings}/3</span>}
            {quality && <span className="rounded-full bg-white/10 px-3 py-1 capitalize">Link: {quality}</span>}
          </div>
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <div className="relative aspect-video overflow-hidden rounded-2xl bg-black ring-1 ring-white/10">
            <video ref={videoEl} autoPlay playsInline muted className={`h-full w-full object-cover ${hasVideo ? "" : "invisible"}`} />
            <audio ref={audioEl} autoPlay />
            {!hasVideo && <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/60">{conn === "live" ? (iv?.mode === "voice" ? "Voice-only interview — no video" : "Candidate camera is off") : statusText[conn]}</div>}
            {conn === "live" && <span className="absolute left-3 top-3 rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold">● LIVE</span>}
            <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs">{micLive ? "Mic on" : "Mic off"}</span>
            {needsAudioClick && conn === "live" && (
              <button onClick={() => roomRef.current?.startAudio().then(() => setNeedsAudioClick(false))} className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold">
                Click to hear the candidate
              </button>
            )}
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl bg-[#11203a] p-5 ring-1 ring-white/10">
              <p className="text-xs font-semibold uppercase tracking-wide text-white/40">Current question</p>
              <p className="mt-2 text-sm leading-relaxed">{q ? q.text : iv?.status === "scheduled" ? "Not started yet" : "—"}</p>
              {q && <p className="mt-2 text-xs text-white/45">{q.kind.replace("_", "-")} · {q.skill}</p>}
            </div>
            <div className="rounded-2xl bg-[#11203a] p-5 ring-1 ring-white/10">
              <p className="text-xs font-semibold uppercase tracking-wide text-white/40">Latest proctoring events</p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {(iv?.events ?? []).slice(-6).reverse().map((e, i) => (
                  <li key={i} className="flex gap-2">
                    <span className={`shrink-0 rounded px-1.5 text-[11px] font-semibold ${e.severity === "critical" ? "bg-red-500" : e.severity === "warning" ? "bg-amber-400 text-slate-900" : "bg-white/10"}`}>{e.severity}</span>
                    <span className="text-white/75">{EVENT_LABEL[e.type]}</span>
                  </li>
                ))}
                {!iv?.events.length && <li className="text-white/40">No events</li>}
              </ul>
            </div>
            <p className="text-xs text-white/40">You are a hidden observer: the candidate can&apos;t see or hear you.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
