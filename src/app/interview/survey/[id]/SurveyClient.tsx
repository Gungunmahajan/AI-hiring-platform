"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Q = { id: string; text: string; qtype: "mcq" | "text"; options: string[]; timeLimitSec: number };
type Info = { jobTitle: string; candidateName: string; status: string; durationMin: number; questionCount?: number };

const tokenKey = (id: string) => `survey-token:${id}`;
const ansKey = (id: string) => `survey-ans:${id}`;

export function SurveyClient({ id }: { id: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [phase, setPhase] = useState<"loading" | "intro" | "running" | "done" | "error">("loading");
  const [err, setErr] = useState("");
  const [code, setCode] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [qs, setQs] = useState<Q[]>([]);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [warn, setWarn] = useState("");
  const tokenRef = useRef("");
  const endAt = useRef(0);
  const pasted = useRef<Record<string, number>>({});
  const sent = useRef(false);
  const joinToken = useRef<string | null>(null);

  const begin = useCallback(async (accessCode: string) => {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch(`/api/interviews/${id}/survey`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-session-token": tokenRef.current },
        body: JSON.stringify({ action: "start", accessCode, joinToken: joinToken.current ?? undefined }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Could not open the form.");
      tokenRef.current = d.token;
      sessionStorage.setItem(tokenKey(id), d.token);
      setQs(d.questions);
      endAt.current = new Date(d.startedAt).getTime() + d.durationMin * 60_000;
      setLeft(Math.max(1, Math.round((endAt.current - Date.now()) / 1000)));
      try { setAnswers(JSON.parse(localStorage.getItem(ansKey(id)) ?? "{}")); } catch { /* none saved */ }
      setPhase("running");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not open the form.");
    } finally {
      setBusy(false);
    }
  }, [id]);

  useEffect(() => {
    let off = false;
    (async () => {
      const r = await fetch(`/api/interviews/${id}`, { cache: "no-store" }).catch(() => null);
      if (off) return;
      if (!r || !r.ok) { setErr("This form link is not valid."); setPhase("error"); return; }
      const v = await r.json();
      setInfo({ jobTitle: v.jobTitle, candidateName: v.candidateName, status: v.status, durationMin: v.durationMin, questionCount: v.questionCount });
      if (v.status === "completed") return setPhase("done");
      joinToken.current = sessionStorage.getItem(`join-token:${id}`);
      const demo = sessionStorage.getItem(`demo-code:${id}`);
      tokenRef.current = sessionStorage.getItem(tokenKey(id)) ?? "";
      if (v.status === "in_progress" && tokenRef.current) return void begin("");
      if (v.status !== "scheduled" && v.status !== "in_progress") { setErr(`This form is ${v.status}.`); return setPhase("error"); }
      setNeedCode(!joinToken.current && !demo);
      if (demo) setCode(demo);
      setPhase("intro");
    })();
    return () => { off = true; };
  }, [id, begin]);

  const submit = useCallback(async (auto = false) => {
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    try {
      const res = await fetch(`/api/interviews/${id}/survey`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-session-token": tokenRef.current },
        body: JSON.stringify({ action: "submit", answers, pasted: pasted.current }),
      });
      if (!res.ok && res.status !== 409) { const d = await res.json().catch(() => ({})); throw new Error(d.error ?? "Could not submit."); }
      localStorage.removeItem(ansKey(id));
      sessionStorage.removeItem(tokenKey(id));
      setPhase("done");
    } catch (e) {
      sent.current = false;
      setWarn(e instanceof Error ? e.message : "Could not submit. Try again.");
    } finally {
      setBusy(false);
    }
    void auto;
  }, [id, answers]);

  useEffect(() => {
    if (phase !== "running") return;
    const t = window.setInterval(() => {
      const s = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setLeft(s);
      if (s <= 0) void submit(true);
    }, 1000);
    return () => window.clearInterval(t);
  }, [phase, submit]);

  useEffect(() => {
    if (phase === "running") try { localStorage.setItem(ansKey(id), JSON.stringify(answers)); } catch { /* storage full */ }
  }, [answers, phase, id]);

  const shell = "mx-auto w-full max-w-2xl px-4 py-8 sm:py-12";
  const card = "rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8";
  const btn = "rounded-xl px-5 py-2.5 text-sm font-semibold transition disabled:opacity-50";

  if (phase === "loading") return <div className="grid min-h-screen place-items-center bg-slate-50 text-sm text-slate-500">Opening your form…</div>;
  if (phase === "error") return <div className="grid min-h-screen place-items-center bg-slate-50 px-4"><p className="max-w-sm text-center text-slate-700">{err}</p></div>;
  if (phase === "done")
    return (
      <div className="grid min-h-screen place-items-center bg-slate-50 px-4">
        <div className={`${card} max-w-md text-center`}>
          <p className="text-3xl">✓</p>
          <h1 className="mt-2 text-xl font-bold text-slate-900">Thank you{info ? `, ${info.candidateName.split(" ")[0]}` : ""}</h1>
          <p className="mt-2 text-sm text-slate-600">We got your form. The hiring team will check it and email you the next step.</p>
        </div>
      </div>
    );

  if (phase === "intro" && info)
    return (
      <div className="min-h-screen bg-slate-50">
        <div className={shell}>
          <div className={card}>
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Survey form</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">{info.jobTitle}</h1>
            <p className="mt-1 text-sm text-slate-600">Hi {info.candidateName.split(" ")[0]}, please answer the questions below in your own words.</p>
            <ul className="mt-5 space-y-2 text-sm text-slate-700">
              <li>• Some questions are multiple choice, some need a written answer.</li>
              <li>• You have about {info.durationMin} minutes. The timer starts when you press Start.</li>
              <li>• No camera or microphone is needed. Your answers are saved as you go.</li>
              <li>• Please do not copy and paste. Pasted text is noted.</li>
            </ul>
            {needCode && (
              <label className="mt-5 block text-sm font-semibold text-slate-700">
                6-digit code from your email
                <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" />
              </label>
            )}
            {err && <p role="alert" className="mt-3 text-sm text-red-600">{err}</p>}
            <button disabled={busy || (needCode && code.length !== 6)} onClick={() => void begin(code)} className={`${btn} mt-6 w-full bg-indigo-600 text-white hover:bg-indigo-700`}>{busy ? "Opening…" : "Start the form"}</button>
          </div>
        </div>
      </div>
    );

  const q = qs[idx];
  if (!q) return null;
  const answered = qs.filter((x) => (answers[x.id] ?? "").trim() !== "").length;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const last = idx === qs.length - 1;
  return (
    <div className="min-h-screen bg-slate-50">
      <div className={shell}>
        <div className="mb-3 flex items-center justify-between text-sm text-slate-600">
          <span>Question {idx + 1} of {qs.length}</span>
          <span className={`font-mono font-semibold ${left < 120 ? "text-red-600" : "text-slate-800"}`}>{mm}:{ss}</span>
        </div>
        <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${((idx + 1) / qs.length) * 100}%` }} /></div>
        <div className={card}>
          <p className="text-lg font-semibold leading-snug text-slate-900">{q.text}</p>
          {q.qtype === "mcq" ? (
            <div className="mt-5 space-y-2.5" role="radiogroup" aria-label="Choose one answer">
              {q.options.map((o, i) => {
                const on = answers[q.id] === String(i);
                return (
                  <button key={i} type="button" role="radio" aria-checked={on} onClick={() => setAnswers((a) => ({ ...a, [q.id]: String(i) }))} className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-[15px] transition ${on ? "border-indigo-500 bg-indigo-50 text-slate-900" : "border-slate-300 bg-white text-slate-800 hover:border-slate-400"}`}>
                    <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[11px] font-bold ${on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-400 text-slate-500"}`}>{String.fromCharCode(65 + i)}</span>
                    <span>{o}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <textarea
              value={answers[q.id] ?? ""}
              onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
              onPaste={(e) => { pasted.current[q.id] = (pasted.current[q.id] ?? 0) + e.clipboardData.getData("text").length; }}
              rows={8}
              placeholder="Type your answer here"
              className="mt-5 w-full resize-y rounded-xl border border-slate-300 px-3.5 py-3 text-[15px] leading-relaxed outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
            />
          )}
          <p className="mt-3 text-xs text-slate-500">Saved automatically</p>
        </div>
        {warn && <p role="alert" className="mt-3 text-sm text-red-600">{warn}</p>}
        <div className="mt-5 flex items-center justify-between">
          <button disabled={idx === 0} onClick={() => setIdx((i) => i - 1)} className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-100`}>Back</button>
          {last ? (
            <button disabled={busy} onClick={() => { setWarn(""); void submit(); }} className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}>{busy ? "Submitting…" : `Submit form (${answered}/${qs.length} answered)`}</button>
          ) : (
            <button onClick={() => setIdx((i) => i + 1)} className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}>Next</button>
          )}
        </div>
      </div>
    </div>
  );
}
