"use client";

import { useState } from "react";
import { CANDIDATE_RULES } from "@/lib/interviewTypes";

const ICON = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", viewBox: "0 0 24 24" } as const;

const CARDS = [
  { t: "Stable Internet", d: "Ensure a stable internet connection.", tone: "bg-blue-50 text-blue-600", icon: "M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0M2 9a15 15 0 0120 0M12 19.5h.01" },
  { t: "Quiet Room", d: "Sit in a quiet room without interruptions.", tone: "bg-amber-50 text-amber-600", icon: "M4 21V5a2 2 0 012-2h8a2 2 0 012 2v16M2 21h20M12 12h.01" },
  { t: "Camera & Microphone", d: "Allow camera and mic access. Use Google Chrome.", tone: "bg-rose-50 text-rose-600", icon: "M9 3h6v8a3 3 0 01-6 0zM5 11a7 7 0 0014 0M12 18v3" },
  { t: "Uninterrupted Time", d: "Keep enough time free. You can't pause once it starts.", tone: "bg-emerald-50 text-emerald-600", icon: "M6 2h12M6 22h12M7 2v4l5 6-5 6v4M17 2v4l-5 6 5 6v4" },
];

function Section({ title, open: initial = false, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(initial);
  return (
    <div className="rounded-3xl border border-slate-200 bg-white shadow-sm">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-6 py-5 text-left text-sm font-semibold uppercase tracking-wide text-slate-800">
        {title}
        <svg {...ICON} className={`h-5 w-5 shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`} aria-hidden><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <div className={`grid transition-all duration-300 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="overflow-hidden"><div className="px-6 pb-6 text-[15px] leading-relaxed text-slate-600">{children}</div></div>
      </div>
    </div>
  );
}

const Bullets = ({ items }: { items: React.ReactNode[] }) => (
  <ul className="list-disc space-y-2.5 pl-5 marker:text-slate-400">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
);

/** Dark "Guidelines" page shown before the device check: read the rules, tick the consent box, continue. */
export function Guidelines({ jobTitle, meta, durationMin, agreed, onAgree, canProceed, onProceed, children }: {
  jobTitle: string; meta: string; durationMin: number; agreed: boolean; onAgree: (v: boolean) => void; canProceed: boolean; onProceed: () => void; children?: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-b from-white via-[#f8f6ff] to-[#efeaff] text-slate-900">
      <div className="relative mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="animate-fade-up text-center">
          <span className="inline-block rounded-full bg-brand-100 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-brand-700">Important</span>
          <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">Guidelines</h1>
          <p className="mt-3 text-slate-600">Please read the following guidelines carefully before proceeding</p>
          <p className="mt-4 inline-block rounded-full bg-white px-4 py-1.5 text-sm text-slate-500 shadow-sm ring-1 ring-slate-200"><span className="font-semibold text-slate-700">{jobTitle}</span> · {meta} · {durationMin} min</p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CARDS.map((c, i) => (
            <div key={c.t} className="rise rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm transition hover:-translate-y-1 hover:shadow-md" style={{ animationDelay: `${i * 90}ms` }}>
              <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${c.tone}`}>
                <svg {...ICON} className="h-7 w-7" aria-hidden><path d={c.icon} /></svg>
              </span>
              <p className="mt-4 font-bold">{c.t}</p>
              <p className="mt-1.5 text-sm text-slate-500">{c.d}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 space-y-4">
          <Section title="System & hardware preparation" open>
            <Bullets items={[
              "Browser: use an up-to-date version of Google Chrome.",
              "Internet: keep a stable connection with good upload and download speed. A wired connection is better than public Wi-Fi.",
              "Audio/Video: use a working webcam and microphone.",
              "Environment: choose a quiet, well-lit room where your face is clearly visible and no other people are present.",
              "Use your device's own camera for the interview. Virtual cameras are detected.",
            ]} />
          </Section>
          <Section title="Setup & initiation">
            <Bullets items={[
              "You will check your camera, microphone and speaker on the next step.",
              "The AI interviewer greets you first, then asks the questions one by one.",
              "Answer out loud. When you stop speaking, the next question starts on its own.",
              "You can repeat a question once it has been read out.",
              "When the interview ends you will see a short thank-you message. Results are shared by email.",
            ]} />
          </Section>
          <Section title="Proctoring rules (avoid disqualification)">
            <Bullets items={[...CANDIDATE_RULES, "Warnings are shown on screen. Too many violations end the interview and it is flagged for review."]} />
          </Section>
        </div>

        {children && <div className="mt-8">{children}</div>}

        <label className="mt-8 flex cursor-pointer items-start gap-4 rounded-3xl border border-slate-200 bg-white px-6 py-5 text-[15px] text-slate-700 shadow-sm">
          <input type="checkbox" checked={agreed} onChange={(e) => onAgree(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-blue-600" />
          I have read and understood the guidelines above. I agree to camera, microphone and screen-activity monitoring and to follow all instructions and proctoring rules during the interview.
        </label>

        <div className="mt-10 text-center">
          <button type="button" disabled={!canProceed} onClick={onProceed} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-10 py-4 text-base font-semibold text-white shadow-lg shadow-brand-500/30 transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none">
            Proceed to Next Step
            <svg {...ICON} className="h-5 w-5" strokeWidth={2.2} aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
          {!canProceed && <p className="mt-4 text-sm text-slate-500">{agreed ? "Enter your access code to proceed" : "Please acknowledge the guidelines to proceed"}</p>}
        </div>
      </div>
    </div>
  );
}
