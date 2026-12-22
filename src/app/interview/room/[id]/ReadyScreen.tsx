"use client";

import { useEffect, useState } from "react";
import type { InterviewRound } from "@/lib/interviewTypes";
import { roundLabel } from "@/lib/hrConfig";

const WAIT_SEC = 60;

/** Last step before the interview: what to expect, and a Start button that must be pressed within 1 minute. */
export function ReadyScreen({ round, jobTitle, name, durationMin, questionCount, error, onStart, onExpire }: {
  round: InterviewRound;
  jobTitle: string;
  name: string;
  durationMin: number;
  questionCount?: number;
  error: string | null;
  onStart: () => Promise<boolean>;
  onExpire: () => void;
}) {
  const [left, setLeft] = useState(WAIT_SEC);
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(false);

  const steps: { title: string; items: string[] }[] = [
    {
      title: "Before you begin",
      items: [
        "Sit in a quiet, well-lit room. Your face must be clearly visible and nobody else should be in the frame.",
        "Use Google Chrome on a laptop or desktop with a stable internet connection.",
        "Keep your camera and microphone on for the whole interview. Use your device's own camera.",
        "Close other tabs, apps and screen-sharing tools. Keep your charger plugged in.",
        "Keep a pen and paper away from the screen. Notes are not allowed unless you are told so.",
      ],
    },
    {
      title: "How the interview works",
      items: [
        `You will be asked ${questionCount ? `${questionCount} questions` : "several questions"}, one at a time, by the AI interviewer.`,
        `The interview lasts about ${durationMin} minutes. The timer for each question is shown on screen.`,
        "The AI greets you first. Each question is read out loud, then you answer out loud.",
        "When you stop speaking, your answer is submitted and the next question starts on its own.",
        "The interviewer may ask a short follow-up if your answer needs more detail.",
        "Once you press Start the interview begins immediately and cannot be paused.",
      ],
    },
    {
      title: "How to answer well",
      items: [
        "Speak clearly, at a steady pace, and answer in your own words.",
        "Give a real example from your work where you can: what you did, how, and the result.",
        "Answer the question that was asked. Stay on topic and be honest if you do not know something.",
        "If you did not hear a question, ask the interviewer to repeat it once it has been read out.",
        "Your answers are recorded and transcribed so the hiring team can review them.",
      ],
    },
    {
      title: "Rules during the interview",
      items: [
        "Stay on this tab. Switching tabs, leaving full screen or leaving the camera frame is recorded as a warning.",
        "Do not use another person, a phone, ChatGPT or any other tool to help you.",
        "Do not open developer tools, extensions or a second screen.",
        "Too many warnings end the interview and it is flagged for review.",
      ],
    },
  ];

  // the "press Start within" clock runs while the candidate reads the guidelines on this one page
  useEffect(() => {
    const end = Date.now() + WAIT_SEC * 1000;
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearInterval(t);
        onExpire();
      }
    }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const urgent = left <= 15;

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-white to-brand-50/60 text-slate-900">
      <header className="border-b border-slate-100 bg-white/80 px-6 py-4 backdrop-blur sm:px-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <p className="inline-flex rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">{roundLabel(round)} · {jobTitle}</p>
            <h1 className="mt-2 text-2xl font-bold sm:text-3xl">You&apos;re all set, {name}</h1>
            <p className="mt-0.5 text-sm text-slate-500">Read the guidelines, confirm, and press Start.</p>
          </div>
          <div className={`rounded-2xl px-5 py-2.5 text-center ${urgent ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-900"}`} role="timer">
            <p className="text-[10px] font-semibold uppercase tracking-wide">Press Start within</p>
            <p className="font-mono text-3xl font-bold tabular-nums leading-tight">{mm}:{ss}</p>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 sm:px-10">
        <div className="grid gap-5 md:grid-cols-2">
          {steps.map((st, n) => (
            <section key={st.title} className="animate-fade-up rounded-3xl bg-white p-6 shadow-[0_18px_50px_-32px_rgba(87,52,240,0.45)] ring-1 ring-brand-100">
              <h2 className="flex items-center gap-3 text-lg font-bold">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-sm text-brand-700">{n + 1}</span>
                {st.title}
              </h2>
              <ul className="mt-4 list-disc space-y-2.5 pl-6 text-[15px] leading-relaxed text-slate-700 marker:text-slate-400">
                {st.items.map((t) => <li key={t}>{t}</li>)}
              </ul>
            </section>
          ))}
        </div>
      </main>

      <footer className="sticky bottom-0 border-t border-slate-200 bg-white/95 px-6 py-4 backdrop-blur sm:px-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-700 lg:max-w-3xl">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" />
            I have read the guidelines. I will answer on my own, without any help, and I agree to the camera, microphone and screen monitoring.
          </label>
          <div className="flex flex-col gap-2 lg:items-end">
            {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
            <button
              type="button"
              disabled={busy || !agreed}
              onClick={async () => {
                setBusy(true);
                const ok = await onStart();
                if (!ok) setBusy(false);
              }}
              className="w-full rounded-xl bg-gradient-to-r from-brand-600 to-brand-700 px-10 py-3.5 text-base font-semibold text-white shadow-lg shadow-brand-600/25 transition hover:brightness-110 disabled:opacity-60 lg:w-auto"
            >
              {busy ? "Starting…" : "Start interview"}
            </button>
            <p className="text-xs text-slate-500">If you do not start in time, this page closes and you will need to rejoin from your email link.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
