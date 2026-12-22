"use client";

import { useEffect, useRef, useState } from "react";

const STEPS = [
  { t: "Choose your role", d: "Pick the job you want and read what it needs.", i: "M3 8h18v11a1 1 0 01-1 1H4a1 1 0 01-1-1V8zM8 8V6a2 2 0 012-2h4a2 2 0 012 2v2M3 13h18" },
  { t: "Upload your resume", d: "We read it and fill in your details for you.", i: "M12 16V4m0 0l-4 4m4-4l4 4M4 20h16" },
  { t: "Schedule your interview", d: "If your profile fits, book a slot that suits you.", i: "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z" },
  { t: "Take the AI interview", d: "Answer by voice, from your own laptop.", i: "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM19 11a7 7 0 01-14 0M12 18v3" },
  { t: "Get the outcome", d: "Your interview report goes to the hiring team.", i: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4" },
];
export const PIN_VH = 260; // how tall the pinned section is, in screen heights: more height = more scrolling per step

// The "how it works" section stays pinned on screen while the page scrolls, and the five steps follow the scroll: the
// further you scroll, the further along the steps go (and the page's own slow auto-scroll drives it the same way).
// Clicking a step scrolls to it.
export function PinnedShowcase({ head }: { head: React.ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const [i, setI] = useState(0);
  const [f, setF] = useState(0); // 0–1 inside the current step
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const span = Math.max(1, r.height - window.innerHeight);
        const p = Math.min(0.9999, Math.max(0, -r.top / span));
        const x = p * STEPS.length;
        setI(Math.floor(x));
        setF(x - Math.floor(x));
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      cancelAnimationFrame(raf);
    };
  }, []);
  const jump = (n: number) => {
    const el = root.current;
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + ((n + 0.5) / STEPS.length) * span, behavior: "smooth" });
  };

  return (
    <section ref={root} data-slide data-pin className="relative mb-16 scroll-mt-[4.5rem]" style={{ height: `${PIN_VH}svh` }}>
      <div className="sticky top-[4.5rem] flex h-[calc(100svh-4.5rem)] flex-col justify-center py-6">
        {head}
        <div className="mt-8 grid items-center gap-8 lg:grid-cols-[1fr_1.1fr]">
          <ol className="space-y-2">
            {STEPS.map((s, n) => {
              const on = n === i;
              return (
                <li key={s.t}>
                  <button type="button" onClick={() => jump(n)} aria-current={on} className={`relative w-full overflow-hidden rounded-2xl border px-4 py-3.5 text-left transition duration-500 ${on ? "border-brand-200 bg-white shadow-lg shadow-brand-500/10" : "border-transparent hover:bg-white/60"}`}>
                    <span className="flex items-center gap-3">
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl transition ${on ? "bg-gradient-to-br from-brand-600 to-fuchsia-500 text-white shadow-md shadow-brand-500/30" : n < i ? "bg-emerald-100 text-emerald-600" : "bg-slate-100 text-slate-500"}`}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={n < i ? "M5 12.5l4.5 4.5L19 7.5" : s.i} /></svg></span>
                      <span>
                        <span className={`block text-sm font-bold ${on ? "text-slate-900" : "text-slate-600"}`}>{s.t}</span>
                        <span className={`grid transition-all duration-500 ${on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}><span className="overflow-hidden text-xs leading-relaxed text-slate-500">{s.d}</span></span>
                      </span>
                    </span>
                    {on && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-brand-500 to-fuchsia-500" style={{ width: `${Math.round(f * 100)}%` }} />}
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="relative">
            <div className="absolute -inset-5 -z-10 rounded-[2.5rem] bg-gradient-to-br from-brand-200/50 via-fuchsia-200/30 to-sky-200/40 blur-2xl" />
            <div className="h-[400px] overflow-hidden rounded-3xl border border-white bg-white p-6 shadow-[0_40px_90px_-45px_rgba(76,29,149,0.5)]">
              <div key={i} className="h-full animate-fade-up">{[<RoleView key="r" />, <ResumeView key="u" />, <SlotView key="s" />, <TalkView key="t" />, <DoneView key="d" />][i]}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const lbl = "text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400";

function RoleView() {
  return (
    <div>
      <p className={lbl}>Role</p>
      <div className="mt-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-400">Search a role, e.g. designer, data…</div>
      <div className="mt-4 flex flex-wrap gap-2">
        {["Data Engineer", "UI / UX Designer", "Android Developer", "Product Manager", "QA Engineer", "DevOps Engineer"].map((r, n) => (
          <span key={r} className={`animate-pop rounded-full border px-3 py-1.5 text-xs font-medium ${n === 1 ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 text-slate-600"}`} style={{ animationDelay: `${n * 70}ms` }}>{r}</span>
        ))}
      </div>
      <div className="mt-5 rounded-2xl bg-brand-50/60 p-4">
        <p className="text-sm font-bold text-slate-900">UI / UX Designer</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-600">Design clear, usable product experiences, from research and flows to polished interfaces.</p>
      </div>
    </div>
  );
}
function ResumeView() {
  return (
    <div>
      <p className={lbl}>Resume</p>
      <div className="mt-3 flex items-center gap-3 rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50/40 p-4">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-brand-600 shadow-sm"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 16V4m0 0l-4 4m4-4l4 4M4 20h16" /></svg></span>
        <div><p className="text-sm font-semibold text-slate-800">resume.pdf</p><p className="text-xs text-emerald-600">Read successfully</p></div>
      </div>
      <div className="mt-4 space-y-2.5">
        {[["Name", "Asha Verma"], ["Email", "asha@example.com"], ["Phone", "+91 98765 43210"]].map(([k, v], n) => (
          <div key={k} className="animate-fade-up flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" style={{ animationDelay: `${300 + n * 250}ms` }}>
            <span className="text-slate-400">{k}</span><span className="font-medium text-slate-800">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
function SlotView() {
  return (
    <div>
      <p className={lbl}>Schedule</p>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {["Mon 12", "Tue 13", "Wed 14", "Thu 15"].map((d, n) => <span key={d} className={`rounded-xl py-2 text-center text-xs font-semibold ${n === 1 ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>{d}</span>)}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {["10:00", "11:30", "12:00", "14:00", "15:30", "17:00"].map((t, n) => <span key={t} className={`animate-pop rounded-xl border py-2.5 text-center text-sm font-medium ${n === 3 ? "border-brand-600 bg-brand-600 text-white shadow-md shadow-brand-500/30" : "border-slate-200 text-slate-600"}`} style={{ animationDelay: `${n * 70}ms` }}>{t}</span>)}
      </div>
      <p className="mt-4 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">Joining link and calendar invite will arrive by email.</p>
    </div>
  );
}
function TalkView() {
  return (
    <div>
      <p className={lbl}>Interview</p>
      <div className="relative mt-3 overflow-hidden rounded-2xl bg-slate-700">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/hr-interviewer.webp" alt="" className="h-44 w-full object-cover object-[50%_20%]" />
        <span className="absolute bottom-2 left-3 text-xs font-semibold text-white">Neha · AI Interviewer</span>
        <span className="absolute bottom-2 right-3 inline-flex h-4 items-end gap-0.5" aria-hidden>{[0, 0.15, 0.3, 0.1].map((d) => <i key={d} className="listen-bar bg-white" style={{ animationDelay: `${d}s` }} />)}</span>
      </div>
      <p className="mt-3 rounded-2xl rounded-tl-sm bg-brand-50 px-3.5 py-2.5 text-sm text-slate-700">Walk me through a design decision you are proud of.</p>
      <p className="ml-8 mt-2 flex items-center gap-2 rounded-2xl rounded-tr-sm bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800"><span className="inline-flex gap-1">{[0, 0.2, 0.4].map((d) => <i key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500" style={{ animationDelay: `${d}s` }} />)}</span>Answering by voice…</p>
    </div>
  );
}
function DoneView() {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <span className="grid h-20 w-20 place-items-center rounded-full bg-emerald-100 text-emerald-600 animate-pop">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" strokeDasharray="24" style={{ animation: "tick-in .7s .25s ease-out both" }} /></svg>
      </span>
      <p className="mt-5 text-lg font-bold text-slate-900">Interview complete</p>
      <p className="mt-1 max-w-xs text-sm text-slate-500">Your report is sent to the hiring team. They will contact you about the next steps.</p>
    </div>
  );
}
