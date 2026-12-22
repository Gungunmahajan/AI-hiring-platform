"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Pos = { left: number; top?: number; bottom?: number; arrow: number; width: number };

/**
 * The small "i": hover it, or tap / press it, to read what a term means.
 * The tip is drawn on top of the page (never clipped by a card), stays inside the screen,
 * opens upwards near the bottom edge, closes on Escape, on a click elsewhere and on scroll.
 */
export function Info({ title, children }: { title: string; children: React.ReactNode }) {
  const [pos, setPos] = useState<Pos | null>(null);
  const [pinned, setPinned] = useState(false); // opened by a click: stays until closed
  const btn = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);

  function show() {
    const el = btn.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.min(260, window.innerWidth - 24);
    const left = Math.max(12, Math.min(r.left + r.width / 2 - width / 2, window.innerWidth - width - 12));
    const above = r.bottom > window.innerHeight * 0.62; // near the bottom of the screen: open upwards
    setPos({ left, width, arrow: Math.max(16, Math.min(width - 16, r.left + r.width / 2 - left)), ...(above ? { bottom: window.innerHeight - r.top + 10 } : { top: r.bottom + 10 }) });
  }
  const hide = () => { setPos(null); setPinned(false); };

  useEffect(() => {
    if (!pos) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    const onDown = (e: MouseEvent) => { const t = e.target as Node; if (!btn.current?.contains(t) && !tip.current?.contains(t)) hide(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("mousedown", onDown); window.removeEventListener("scroll", hide, true); window.removeEventListener("resize", hide); };
  }, [pos]);

  const below = pos?.top !== undefined;
  return (
    <span className="relative ml-1.5 inline-flex align-middle normal-case tracking-normal" onMouseEnter={show} onMouseLeave={() => { if (!pinned) setPos(null); }}>
      <button
        ref={btn}
        type="button"
        aria-label={`About: ${title}`}
        aria-expanded={pos !== null}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (pos && pinned) hide(); else { show(); setPinned(true); } }}
        className="grid h-[18px] w-[18px] place-items-center rounded-full border border-amber-300 bg-amber-50 font-serif text-[11px] font-bold italic leading-none text-amber-700 shadow-sm transition hover:scale-110 hover:border-amber-400 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
      >i</button>
      {pos && createPortal(
        <span
          ref={tip}
          role="tooltip"
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width }}
          className="fixed z-[100] rounded-xl border border-brand-100 bg-white px-3.5 py-3 text-left text-[13px] font-normal normal-case leading-snug tracking-normal text-ink/75 shadow-[0_18px_50px_-12px_rgba(40,30,90,0.35)] [animation:fade-in_.14s_ease-out]"
        >
          <span aria-hidden style={{ left: pos.arrow - 6 }} className={`absolute h-3 w-3 rotate-45 border-brand-100 bg-white ${below ? "-top-1.5 border-l border-t" : "-bottom-1.5 border-b border-r"}`} />
          <span className="mb-1 flex items-center gap-2 text-[13px] font-bold text-ink">
            <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber-100 font-serif text-[11px] italic text-amber-800">i</span>{title}
          </span>
          <span className="block">{children}</span>
        </span>,
        document.body,
      )}
    </span>
  );
}

/** A section heading: a soft icon tile, the title and one short line under it. */
export function StepHead({ n, title, sub }: { n?: number; title: string; sub?: string }) {
  return (
    <div className="flex items-start gap-3">
      {n !== undefined && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand-600 text-sm font-bold text-white shadow-sm">{n}</span>}
      <div><h2 className="text-lg font-bold leading-tight text-ink">{title}</h2>{sub && <p className="mt-0.5 text-sm text-ink/55">{sub}</p>}</div>
    </div>
  );
}
