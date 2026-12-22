"use client";

import { useEffect, useRef, useState } from "react";

export type ReplayItem = { t: number; who: "ai" | "candidate"; text: string; tag?: string; score?: number };

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** The finished interview played back like it happened: the recording, with the interviewer's questions and the candidate's answers following along. */
export function Replay({ src, downloadHref, sizeMb, items, interviewer }: { src: string; downloadHref: string; sizeMb: string; items: ReplayItem[]; interviewer: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [now, setNow] = useState(0);

  const active = items.reduce((a, it, i) => (it.t <= now + 0.25 ? i : a), -1);

  useEffect(() => {
    const el = list.current?.children[active] as HTMLElement | undefined;
    if (el && list.current) list.current.scrollTo({ top: el.offsetTop - list.current.clientHeight / 3, behavior: "smooth" });
  }, [active]);

  function seek(t: number) {
    const v = video.current;
    if (!v) return;
    v.currentTime = Math.max(0, t);
    void v.play().catch(() => {});
  }

  const cur = active >= 0 ? items[active] : null;
  return (
    <div className="card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Interview replay</h2>
          <p className="mt-0.5 text-xs text-ink/50">Watch the full interview. Click any line to jump to that moment.</p>
        </div>
        <a href={downloadHref} className="text-sm font-semibold text-brand-600 hover:underline">Download ({sizeMb} MB)</a>
      </div>

      <div className="mt-4 grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        <div>
          <div className="relative overflow-hidden rounded-xl bg-black">
            <video ref={video} controls preload="metadata" src={src} onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} className="aspect-video w-full" />
            {cur && (
              <div className="pointer-events-none absolute inset-x-0 bottom-14 px-4">
                <p className="mx-auto max-w-[92%] rounded-lg bg-black/70 px-3 py-2 text-center text-sm leading-snug text-white">
                  <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/60">{cur.who === "ai" ? interviewer : "Candidate"}</span>
                  {cur.text.length > 220 ? `${cur.text.slice(0, 220)}…` : cur.text}
                </p>
              </div>
            )}
          </div>
          <p className="mt-2 text-xs text-ink/45">The video has the candidate&apos;s camera and voice. The interviewer&apos;s lines are shown as captions and in the conversation next to it.</p>
        </div>

        <ol ref={list} className="relative max-h-[26rem] space-y-2.5 overflow-y-auto pr-1">
          {items.map((it, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => seek(it.t)}
                className={`w-full rounded-xl px-3.5 py-2.5 text-left text-sm transition ${it.who === "ai" ? "bg-brand-50 text-ink" : "bg-slate-100 text-ink"} ${i === active ? "ring-2 ring-brand-500" : "ring-1 ring-transparent hover:ring-slate-300"}`}
              >
                <span className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink/45">
                  <span>{it.who === "ai" ? `${interviewer}${it.tag ? ` · ${it.tag}` : ""}` : "Candidate"}</span>
                  <span className="tabular-nums">{mmss(it.t)}{it.score !== undefined ? ` · ${it.score}/10` : ""}</span>
                </span>
                <span className="mt-1 block whitespace-pre-wrap leading-snug">{it.text || <i className="text-ink/40">No answer</i>}</span>
              </button>
            </li>
          ))}
          {items.length === 0 && <li className="text-sm text-ink/45">The conversation appears here once answers are saved.</li>}
        </ol>
      </div>
    </div>
  );
}
