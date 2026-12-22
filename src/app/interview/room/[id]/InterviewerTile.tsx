"use client";

import { useEffect, useRef, useState } from "react";
import { INTERVIEWER } from "@/lib/interviewTypes";
import { placeHead } from "@/lib/headAvatar";

/**
 * The interviewer on a video-call card. Left: her face (the Tavus video), never covered.
 * Right, inside the same card: what she is saying, appearing word by word as she speaks.
 */
export function InterviewerTile({ speaking, stream, volume = 1, caption, label, poster, headEl }: { speaking: boolean; stream?: MediaStream | null; volume?: number; caption?: string; label?: string; poster?: string | null; headEl?: HTMLElement | null }) {
  const headHost = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    // the 3D interviewer lives in a canvas the room created; show it in this card
    const host = headHost.current;
    if (!host || !headEl) return;
    placeHead(headEl, host);
    return () => placeHead(headEl, null);
  }, [headEl]);
  const vid = useRef<HTMLVideoElement | null>(null);
  const capRef = useRef<HTMLDivElement | null>(null);
  const [blocked, setBlocked] = useState(false); // the browser refused to play her voice until the candidate interacts

  useEffect(() => {
    if (capRef.current) capRef.current.scrollTop = capRef.current.scrollHeight; // keep the words being spoken in view
  }, [caption]);

  useEffect(() => {
    const el = vid.current;
    if (!el) return;
    if (el.srcObject !== (stream ?? null)) el.srcObject = stream ?? null;
    el.volume = volume;
    if (!stream) return;
    const tryPlay = () => el.play().then(() => setBlocked(false), () => setBlocked(true));
    void tryPlay();
    // Chrome may hold back sound until the page is touched: retry on the first click or key press.
    const again = () => void tryPlay();
    window.addEventListener("pointerdown", again, { once: true });
    window.addEventListener("keydown", again, { once: true });
    return () => {
      window.removeEventListener("pointerdown", again);
      window.removeEventListener("keydown", again);
    };
  }, [stream, volume]);

  return (
    <div className="mx-auto w-full" style={{ maxWidth: "min(100%, 860px, calc((100vh - 18rem) * 16 / 9))" }}>
      {/* her face: a 16:9 stage, never covered by text */}
      <div className={`room-stage relative aspect-video w-full overflow-hidden rounded-3xl shadow-2xl ring-1 transition-shadow duration-300 ${speaking ? "ring-2 ring-indigo-400 shadow-indigo-500/30" : "ring-slate-200"}`}>
        {headEl ? (
          <div ref={headHost} className="absolute inset-0 bg-gradient-to-b from-slate-300 to-slate-400" />
        ) : stream ? (
          <video ref={vid} autoPlay playsInline className="absolute inset-0 h-full w-full object-cover object-[50%_30%]" />
        ) : poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="Interviewer" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div className="absolute inset-0 grid place-items-center">
            <span className="grid h-28 w-28 place-items-center rounded-full bg-indigo-500/90 text-5xl font-bold text-white shadow-lg">{INTERVIEWER.name.charAt(0)}</span>
          </div>
        )}
        {stream && blocked ? (
          <button type="button" onClick={() => vid.current?.play().then(() => setBlocked(false)).catch(() => {})} className="absolute inset-x-0 top-3 mx-auto w-fit rounded-full bg-white/95 px-4 py-1.5 text-xs font-semibold text-slate-800 shadow">Tap to hear {INTERVIEWER.name}</button>
        ) : null}
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-gradient-to-t from-black/75 via-black/40 to-transparent px-4 pb-3 pt-16 text-left text-white">
          {caption ? <div ref={capRef} className="mx-auto max-h-24 w-full max-w-2xl overflow-hidden rounded-xl bg-black/45 px-4 py-2.5 text-center text-base font-medium leading-relaxed backdrop-blur-sm sm:text-lg">{caption}</div> : <div ref={capRef} />}
          <div className="flex items-end justify-between">
            <div className="flex items-center gap-2 rounded-lg bg-black/40 px-3 py-1.5 backdrop-blur">
              <span className={`inline-flex h-4 items-end gap-0.5 ${speaking ? "" : "opacity-40"}`} aria-hidden>
                {[0, 0.15, 0.3, 0.1].map((d, i) => <i key={i} className="listen-bar bg-white" style={speaking ? { animationDelay: `${d}s` } : { animation: "none", height: 4 }} />)}
              </span>
              <p className="text-sm font-semibold leading-tight">{INTERVIEWER.name} <span className="font-normal text-white/70">· {INTERVIEWER.title}</span></p>
            </div>
            {label ? <span className="rounded-full bg-black/45 px-3 py-1 text-xs font-semibold text-white/90 backdrop-blur">{label}</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
