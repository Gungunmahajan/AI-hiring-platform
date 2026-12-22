"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Job } from "@/lib/jobs";
import type { ScreeningResult } from "@/lib/screening";
import {
  IconArrowRight, IconCheck, IconCompass, IconFile, IconGrad, IconSparkles, IconUpload, IconX,
} from "@/components/Icons";

type Stage = "upload" | "screening" | "result" | "details" | "submitted";

const MAX_MB = 5;
const ACCEPT = [".pdf", ".docx"];
const CHECKS = ["Analyzing skills…", "Checking experience…", "Matching role & qualifications…", "Calculating match score…"];

export function ApplyFlow({ job }: { job: Job }) {
  const [stage, setStage] = useState<Stage>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScreeningResult | null>(null);
  const [sample, setSample] = useState<"strong" | "weak" | null>(null);
  const [appRef, setAppRef] = useState<string | null>(null);

  const step = stage === "details" ? 2 : stage === "submitted" ? 3 : 1;

  async function runScreening(sample?: "strong" | "weak") {
    setError(null);
    setStage("screening");
    setSample(sample ?? null);
    const fd = new FormData();
    fd.set("jobId", job.id);
    if (sample) fd.set("sample", sample);
    else if (file) fd.set("resume", file);

    const minDelay = new Promise((r) => setTimeout(r, 3600));
    try {
      const [res] = await Promise.all([fetch("/api/screen", { method: "POST", body: fd }), minDelay]);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Screening failed.");
      setResult(data as ScreeningResult);
      setStage("result");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Screening failed.");
      setStage("upload");
    }
  }

  return (
    <div className="card p-5 shadow-[0_30px_60px_-35px_rgba(45,25,130,0.35)] sm:p-8">
      <Stepper step={step} />
      <div className="mt-8">
        {stage === "upload" && (
          <UploadStep file={file} setFile={setFile} error={error} setError={setError} onNext={() => runScreening()} onSample={runScreening} />
        )}
        {stage === "screening" && <ScreeningStep />}
        {stage === "result" && result && (
          <ResultStep result={result} onContinue={() => setStage("details")} onRetry={() => { setResult(null); setFile(null); setStage("upload"); }} />
        )}
        {stage === "details" && result && (
          <DetailsStep
            job={job}
            file={file}
            sample={sample}
            onBack={() => setStage("result")}
            onSubmitted={(ref) => { setAppRef(ref); setStage("submitted"); }}
          />
        )}
        {stage === "submitted" && result && <SubmittedStep job={job} result={result} appRef={appRef} />}
      </div>
    </div>
  );
}

/* ---------- Stepper ---------- */

function Stepper({ step }: { step: number }) {
  const labels = ["Resume", "Details", "Submit"];
  return (
    <ol className="flex items-center">
      {labels.map((l, i) => {
        const n = i + 1;
        const done = n < step;
        const active = n === step;
        return (
          <li key={l} className={`flex items-center ${i < labels.length - 1 ? "flex-1" : ""}`}>
            <span className="flex items-center gap-2">
              <span
                className={`grid h-8 w-8 place-items-center rounded-full text-sm font-bold transition ${
                  done ? "bg-emerald-500 text-white" : active ? "bg-brand-600 text-white ring-4 ring-brand-100" : "bg-ink/5 text-ink/40"
                }`}
              >
                {done ? <IconCheck width={16} height={16} /> : n}
              </span>
              <span className={`text-sm font-semibold ${active ? "text-ink" : "text-ink/45"}`}>{l}</span>
            </span>
            {i < labels.length - 1 && <span className={`mx-3 h-0.5 flex-1 rounded ${done ? "bg-emerald-400" : "bg-ink/10"}`} />}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- Step 1: upload ---------- */

function UploadStep({ file, setFile, error, setError, onNext, onSample }: {
  file: File | null; setFile: (f: File | null) => void; error: string | null; setError: (e: string | null) => void;
  onNext: () => void; onSample: (s: "strong" | "weak") => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  function pick(f: File | undefined) {
    if (!f) return;
    const ok = ACCEPT.some((ext) => f.name.toLowerCase().endsWith(ext));
    if (!ok) return setError("Please upload a PDF or DOCX file.");
    if (f.size > MAX_MB * 1024 * 1024) return setError(`File is larger than ${MAX_MB} MB.`);
    setError(null);
    setFile(f);
  }

  return (
    <div className="animate-fade-up">
      <label className="text-sm font-semibold">Upload resume <span className="text-rose-500">*</span></label>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
        className={`mt-2 flex w-full flex-col items-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
          drag ? "border-brand-500 bg-brand-50" : "border-brand-200 bg-brand-50/40 hover:border-brand-400 hover:bg-brand-50"
        }`}
      >
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white text-brand-600 shadow-md shadow-brand-500/10">
          <IconUpload width={28} height={28} />
        </span>
        <span className="mt-4 font-semibold">Drag & drop your resume here</span>
        <span className="text-sm text-ink/55">or <span className="font-semibold text-brand-600 underline">click to upload</span></span>
        <span className="mt-1 text-xs text-ink/45">PDF / DOCX, up to {MAX_MB} MB</span>
      </button>
      <input ref={inputRef} type="file" accept={ACCEPT.join(",")} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />

      {file && (
        <div className="animate-pop mt-4 flex items-center gap-3 rounded-2xl border border-ink/10 p-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><IconFile /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{file.name}</p>
            <p className="text-xs text-ink/50">{(file.size / 1024 / 1024).toFixed(1)} MB</p>
          </div>
          <span className="grid h-7 w-7 place-items-center rounded-full bg-emerald-500 text-white"><IconCheck width={15} height={15} /></span>
          <button type="button" onClick={() => setFile(null)} aria-label="Remove file" className="rounded-full p-1.5 text-ink/50 hover:bg-ink/5 hover:text-ink">
            <IconX width={18} height={18} />
          </button>
        </div>
      )}

      {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-700">{error}</p>}

      <div className="mt-6 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-ink/55">
          No resume handy? Try a demo:{" "}
          <button type="button" onClick={() => onSample("strong")} className="font-semibold text-brand-600 hover:underline">ML profile</button>
          {" · "}
          <button type="button" onClick={() => onSample("weak")} className="font-semibold text-brand-600 hover:underline">Designer profile</button>
        </div>
        <button
          type="button"
          disabled={!file}
          onClick={onNext}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
        >
          Next <IconArrowRight width={18} height={18} />
        </button>
      </div>
    </div>
  );
}

/* ---------- Step 1b: screening animation ---------- */

function ScreeningStep() {
  const [done, setDone] = useState(0);
  const [pct, setPct] = useState(4);
  useEffect(() => {
    const t1 = setInterval(() => setDone((d) => Math.min(d + 1, CHECKS.length)), 850);
    const t2 = setInterval(() => setPct((p) => Math.min(p + 3, 96)), 100);
    return () => { clearInterval(t1); clearInterval(t2); };
  }, []);

  return (
    <div className="animate-fade-up flex flex-col items-center py-6 text-center">
      <div className="relative">
        <span className="absolute inset-0 animate-ping rounded-2xl bg-brand-400/30" />
        <span className="relative grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-fuchsia-500 font-display text-lg font-bold text-white shadow-lg shadow-brand-500/40">AI</span>
      </div>
      <h2 className="mt-6 font-display text-2xl font-bold">Screening your resume…</h2>
      <p className="mt-1 text-sm text-ink/55">Matching your resume with the job requirements</p>

      <ul className="mt-7 w-full max-w-sm space-y-3 text-left">
        {CHECKS.map((c, i) => (
          <li key={c} className={`flex items-center gap-3 text-sm transition ${i < done ? "text-ink" : "text-ink/35"}`}>
            <span className={`grid h-6 w-6 place-items-center rounded-full transition ${i < done ? "bg-emerald-500 text-white" : "border-2 border-ink/15"}`}>
              {i < done && <IconCheck width={14} height={14} />}
            </span>
            {c}
          </li>
        ))}
      </ul>

      <div className="mt-8 flex w-full max-w-sm items-center gap-3">
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-brand-50">
          <div className="shimmer-bar animate-shimmer h-full rounded-full transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
        <span className="w-10 text-right text-sm font-semibold tabular-nums">{pct}%</span>
      </div>
    </div>
  );
}

/* ---------- Step 1c: result ---------- */

const decisionUi = {
  proceed: { title: "Resume matched!", tone: "emerald", sub: "Great! Your profile matches the job requirements. Proceed to complete your application." },
  hr_review: { title: "Good partial match", tone: "amber", sub: "You match many requirements. Our HR team will review your application personally." },
  not_matched: { title: "Not a role match", tone: "rose", sub: "Your resume doesn't meet the key requirements for this role — here's exactly why, and what could fit better." },
} as const;

const tones = {
  emerald: { box: "border-emerald-200 bg-emerald-50", icon: "bg-emerald-500", pill: "bg-emerald-500/15 text-emerald-700", text: "text-emerald-900" },
  amber: { box: "border-amber-200 bg-amber-50", icon: "bg-amber-500", pill: "bg-amber-500/15 text-amber-700", text: "text-amber-900" },
  rose: { box: "border-rose-200 bg-rose-50", icon: "bg-rose-500", pill: "bg-rose-500/15 text-rose-700", text: "text-rose-900" },
};

function ResultStep({ result, onContinue, onRetry }: { result: ScreeningResult; onContinue: () => void; onRetry: () => void }) {
  const ui = decisionUi[result.decision];
  const t = tones[ui.tone];
  const [openEvidence, setOpenEvidence] = useState<string | null>(null);

  return (
    <div className="animate-fade-up space-y-6">
      <div className={`rounded-2xl border p-5 sm:p-6 ${t.box}`}>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`animate-pop grid h-10 w-10 place-items-center rounded-full text-white ${t.icon}`}>
            {result.decision === "not_matched" ? <IconX /> : <IconCheck />}
          </span>
          <h2 className={`font-display text-2xl font-bold ${t.text}`}>{ui.title}</h2>
          <span className={`ml-auto rounded-full px-3 py-1 font-display text-lg font-bold ${t.pill}`}>{result.score}%</span>
        </div>
        <p className={`mt-3 text-sm ${t.text} opacity-80`}>Role match score for {result.jobTitle}. {ui.sub}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[["Required skills", result.breakdown.required, "60%"], ["Bonus skills", result.breakdown.preferred, "20%"], ["Experience", result.breakdown.experience, "20%"]].map(([l, v, w]) => (
          <div key={String(l)} className="rounded-2xl border border-ink/10 p-4">
            <div className="flex justify-between text-xs font-semibold text-ink/60"><span>{l}</span><span className="text-ink/40">weight {w}</span></div>
            <p className="mt-1 font-display text-2xl font-bold">{v}%</p>
            <div className="mt-2 h-1.5 rounded-full bg-brand-50"><div className="h-1.5 rounded-full bg-gradient-to-r from-brand-500 to-fuchsia-500" style={{ width: `${v}%` }} /></div>
          </div>
        ))}
      </div>

      <div>
        <h3 className="flex items-center gap-2 text-sm font-bold"><IconSparkles width={16} height={16} className="text-brand-600" /> Why this score — with evidence</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {[...result.matchedRequired, ...result.matchedPreferred].map((m) => (
            <button
              key={m.skill}
              type="button"
              onClick={() => setOpenEvidence(openEvidence === m.skill ? null : m.skill)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                openEvidence === m.skill ? "bg-emerald-600 text-white" : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
              }`}
            >
              <IconCheck width={13} height={13} /> {m.skill}
            </button>
          ))}
          {[...result.missingRequired].map((s) => (
            <span key={s} className="flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700">
              <IconX width={13} height={13} /> {s} <span className="font-normal opacity-70">required</span>
            </span>
          ))}
        </div>
        {openEvidence && (
          <p className="animate-pop mt-3 rounded-xl border-l-4 border-emerald-400 bg-emerald-50/60 p-3 text-sm italic text-ink/70">
            “{[...result.matchedRequired, ...result.matchedPreferred].find((m) => m.skill === openEvidence)?.snippet}”
          </p>
        )}
        {!openEvidence && result.matchedRequired.length + result.matchedPreferred.length > 0 && (
          <p className="mt-2 text-xs text-ink/45">Tip: click a matched skill to see the resume line behind it.</p>
        )}
        <ul className="mt-4 space-y-1.5 text-sm text-ink/70">
          {result.reasons.map((r) => <li key={r}>• {r}</li>)}
        </ul>
      </div>

      {result.decision !== "proceed" && (
        <div className="rounded-2xl border border-brand-100 bg-brand-50/50 p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold"><IconGrad width={16} height={16} className="text-brand-600" /> How to improve & reapply</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-ink/70">
            {result.improvementTips.map((t) => <li key={t}>• {t}</li>)}
          </ul>
        </div>
      )}

      {result.alternatives.length > 0 && (
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-900"><IconCompass width={16} height={16} /> Roles that fit you better</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {result.alternatives.map((a) => (
              <Link key={a.jobId} href={`/jobs/${a.jobId}/apply`} className="group flex items-center justify-between rounded-xl border border-emerald-200 bg-white p-4 transition hover:border-emerald-400 hover:shadow-md">
                <div>
                  <p className="font-semibold">{a.title}</p>
                  <p className="text-xs text-emerald-700">Estimated match {a.score}%</p>
                </div>
                <IconArrowRight className="text-emerald-600 transition group-hover:translate-x-1" />
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col-reverse gap-3 border-t border-ink/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={onRetry} className="text-sm font-semibold text-ink/55 hover:text-ink">← Upload a different resume</button>
        {result.decision === "not_matched" ? (
          <button type="button" onClick={onContinue} className="rounded-xl border border-ink/15 px-5 py-3 text-sm font-semibold text-ink/75 transition hover:bg-ink/5">
            Submit anyway for HR review
          </button>
        ) : (
          <button type="button" onClick={onContinue} className="inline-flex items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 font-semibold text-white transition hover:bg-brand-600">
            Continue to application <IconArrowRight width={18} height={18} />
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------- Step 2: details ---------- */

function DetailsStep({ job, file, sample, onBack, onSubmitted }: {
  job: Job;
  file: File | null;
  sample: "strong" | "weak" | null;
  onBack: () => void;
  onSubmitted: (ref: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const field = "mt-1.5 w-full rounded-xl border border-ink/15 bg-white px-4 py-3 text-sm outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-100";

  // Saves the application on the server (it re-screens the resume itself) and gets back a signed reference.
  async function submit(form: HTMLFormElement) {
    const f = new FormData(form);
    const body = new FormData();
    body.set("jobId", job.id);
    body.set("name", String(f.get("name") ?? "").trim());
    body.set("email", String(f.get("email") ?? "").trim());
    body.set("phone", String(f.get("phone") ?? "").trim());
    if (sample) body.set("sample", sample);
    else if (file) body.set("resume", file);
    setErr(null);
    setBusy(true);
    try {
      const r = await fetch("/api/applications", { method: "POST", body });
      const d = (await r.json().catch(() => ({}))) as { ref?: string; error?: string };
      if (!r.ok || !d.ref) throw new Error(d.error ?? "Couldn't submit your application. Please try again.");
      onSubmitted(d.ref);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't submit your application. Please try again.");
      setBusy(false);
    }
  }

  return (
    <form
      className="animate-fade-up"
      onSubmit={(e) => { e.preventDefault(); if (!busy) void submit(e.currentTarget); }}
    >
      <h2 className="font-display text-2xl font-bold">Your details</h2>
      <p className="mt-1 text-sm text-ink/55">Just the essentials — your resume already told us the rest.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">Full name *<input required name="name" className={field} placeholder="Your full name" /></label>
        <label className="text-sm font-semibold">Email *<input required type="email" name="email" className={field} placeholder="you@example.com" /></label>
        <label className="text-sm font-semibold">Phone *<input required type="tel" name="phone" className={field} placeholder="+91 …" /></label>
        <label className="text-sm font-semibold">Current city<input name="city" className={field} placeholder="e.g. Gurugram" /></label>
        <label className="text-sm font-semibold">LinkedIn / portfolio<input type="url" name="link" className={field} placeholder="https://…" /></label>
        <label className="text-sm font-semibold">Notice period
          <select name="notice" className={field} defaultValue="">
            <option value="" disabled>Select</option>
            <option>Immediate</option><option>15 days</option><option>30 days</option><option>60+ days</option>
          </select>
        </label>
      </div>
      <label className="mt-5 flex items-start gap-3 text-sm text-ink/65">
        <input required type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-600" />
        I agree that my resume and interview answers can be evaluated by AI, with final decisions made by the HR team.
      </label>
      {err && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p>}
      <div className="mt-8 flex items-center justify-between border-t border-ink/10 pt-6">
        <button type="button" onClick={onBack} disabled={busy} className="text-sm font-semibold text-ink/55 hover:text-ink">← Back</button>
        <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 font-semibold text-white transition hover:bg-brand-600 disabled:opacity-60">
          {busy ? "Submitting…" : <>Submit application <IconArrowRight width={18} height={18} /></>}
        </button>
      </div>
    </form>
  );
}

/* ---------- Step 3: submitted ---------- */

function SubmittedStep({ job, result, appRef }: { job: Job; result: ScreeningResult; appRef: string | null }) {
  const next = result.decision === "proceed"
    ? ["Resume screened ✓", "Schedule & take your AI interview", "Answer evaluation", "HR review & final selection"]
    : ["Resume screened ✓", "HR reviews your application", "AI interview (if shortlisted)", "Final selection"];
  return (
    <div className="animate-fade-up flex flex-col items-center py-4 text-center">
      <span className="animate-pop grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30"><IconCheck width={32} height={32} /></span>
      <h2 className="mt-5 font-display text-2xl font-bold">Application submitted!</h2>
      <p className="mt-1 max-w-md text-sm text-ink/55">Thanks for applying for {job.title}. Here&apos;s what happens next.</p>
      <ol className="mt-8 w-full max-w-sm space-y-0 text-left">
        {next.map((s, i) => (
          <li key={s} className="relative flex gap-4 pb-6 last:pb-0">
            {i < next.length - 1 && <span className="absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5 bg-brand-100" />}
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${i === 0 ? "bg-emerald-500 text-white" : i === 1 ? "bg-brand-600 text-white ring-4 ring-brand-100" : "bg-ink/5 text-ink/40"}`}>{i + 1}</span>
            <span className={`pt-1 text-sm font-medium ${i <= 1 ? "text-ink" : "text-ink/45"}`}>{s}</span>
          </li>
        ))}
      </ol>
      {result.decision === "proceed" && appRef && (
        <Link
          href={`/interview/schedule/${appRef}`}
          className="mt-8 inline-flex items-center gap-2 rounded-full bg-brand-600 px-6 py-3 font-semibold text-white transition hover:bg-brand-700"
        >
          Schedule your AI interview <IconArrowRight width={18} height={18} />
        </Link>
      )}
      <Link href="/jobs" className="mt-6 text-sm font-semibold text-brand-600 hover:underline">Browse other roles →</Link>
    </div>
  );
}
