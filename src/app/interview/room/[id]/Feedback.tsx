"use client";

import { useState } from "react";
import type { InterviewRound } from "@/lib/interviewTypes";

const MOODS = [
  { label: "Poor", face: "😡" },
  { label: "Nah!", face: "😕" },
  { label: "Okay", face: "😑" },
  { label: "Nice", face: "😀" },
  { label: "Loved it!", face: "😍" },
];

/** Dark end screen: how the interview went (if it ended normally), then a 1-5 mood rating and an optional comment. */
export function Feedback({ interviewId, token, name, fullName, jobTitle, companyName, resultWithin, round, terminated, reason }: { interviewId: string; token: string; name: string; fullName: string; jobTitle: string; companyName: string | null; resultWithin?: string | null; round: InterviewRound; terminated: boolean; reason?: string }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "done">("idle");
  const [error, setError] = useState("");

  async function submit() {
    if (!rating || state === "saving") return;
    setState("saving");
    setError("");
    try {
      const r = await fetch(`/api/interviews/${interviewId}/feedback`, { method: "POST", headers: { "Content-Type": "application/json", "x-session-token": token }, body: JSON.stringify({ rating, comment }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn't send your feedback.");
      setState("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send your feedback.");
      setState("idle");
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-b from-white via-[#f8f6ff] to-[#efeaff] text-slate-900">
      <div className="relative mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-5 py-12 text-center">
        <div className="animate-fade-up w-full">
          {terminated ? (
            <>
              <h1 className="text-3xl font-bold">Interview ended</h1>
              <p className="mt-3 text-slate-600">The interview was stopped by the proctoring system: <b className="text-slate-800">{reason}</b>. We will review it and get back to you.</p>
            </>
          ) : (
            <>
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-3xl text-emerald-600" aria-hidden>✓</div>
              <h1 className="mt-5 text-3xl font-bold sm:text-4xl">Interview Completed!</h1>
              <p className="mt-3 text-slate-600">Your responses have been submitted successfully, {name}, and are now under review.{resultWithin ? <> You will receive your result by email within <b className="text-slate-800">{resultWithin}</b>. If you are selected, the HR team will contact you for the next steps and onboarding.</> : null}</p>
            </>
          )}

          <div className="mt-10 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            {state === "done" ? (
              <div className="animate-pop py-6">
                <p className="text-5xl">{MOODS[rating - 1].face}</p>
                <p className="mt-4 text-xl font-bold">Thanks for your feedback!</p>
                <p className="mt-1 text-sm text-slate-500">It helps us make the interview better. You can close this page now.</p>
              </div>
            ) : (
              <>
                <span className="inline-block rounded-full bg-amber-50 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-amber-700">Feedback</span>
                <h2 className="mt-4 text-2xl font-bold sm:text-3xl">How was your <span className="text-brand-600">experience?</span></h2>
                <p className="mt-2 text-sm text-slate-500">Your review helps us improve the interview and make it friendlier.</p>
                <div className="mt-7 flex justify-center gap-2 sm:gap-4" role="radiogroup" aria-label="Rate your experience">
                  {MOODS.map((m, i) => {
                    const on = rating === i + 1;
                    return (
                      <button key={m.label} type="button" role="radio" aria-checked={on} onClick={() => setRating(i + 1)} className="group flex flex-col items-center gap-2">
                        <span className={`grid h-14 w-14 place-items-center rounded-full text-3xl ring-2 transition duration-200 sm:h-16 sm:w-16 ${on ? "scale-110 bg-brand-50 ring-brand-500" : "bg-slate-100 ring-transparent group-hover:-translate-y-1 group-hover:bg-brand-50"}`}>{m.face}</span>
                        <span className={`rounded-lg px-2 py-0.5 text-xs font-semibold ${on ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
                <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={4} placeholder="Tell us more about your experience…" className="mt-7 w-full resize-none rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-100" />
                {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
                <button type="button" onClick={submit} disabled={!rating || state === "saving"} className="mt-5 w-full rounded-full bg-brand-600 py-3.5 font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400">
                  {state === "saving" ? "Sending…" : "Submit Feedback"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
