"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { IconBrain, IconClock, IconVideo } from "@/components/Icons";
import { BookingConfirmedModal, type ConfirmedBooking } from "./BookingConfirmedModal";

export type BookingJob = { id: string; title: string; summary: string; skills: string[]; team: string };

const INTERVIEW_TYPE = "AI Interview (video)";
const PHONE = /^\+?[0-9][0-9 ()-]{5,24}$/;
const RESUME_TYPES = ".pdf,.docx,.txt";
const RESUME_MAX = 5 * 1024 * 1024;
const DAY = 86_400_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type Month = { y: number; m: number }; // m: 0–11
type SlotResult = { key: string; slots: number[]; error: string | null };
type Zone = { id: string; label: string };

const pad = (n: number) => String(n).padStart(2, "0");
const monthIndex = (x: Month) => x.y * 12 + x.m;
const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** YYYY-MM-DD of an instant in a time zone. */
function dayKey(ms: number, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
}
function monthOf(ms: number, tz: string): Month {
  const [y, m] = dayKey(ms, tz).split("-").map(Number);
  return { y, m: m - 1 };
}
function offsetLabel(tz: string, at: number) {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName");
    return part?.value ?? "";
  } catch {
    return "";
  }
}
function allZones(current: string, at: number): Zone[] {
  const ids = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  const list = ids.includes(current) ? ids : [current, ...ids];
  return list.map((id) => ({ id, label: `${id.replace(/_/g, " ")} (${offsetLabel(id, at)})` }));
}

// Browser-only values, read once per mount (they can't be computed during server prerender).
type ClientInfo = { zone: string; now: number };
let clientInfo: ClientInfo | null = null;
const readClientInfo = () => (clientInfo ??= { zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", now: Date.now() });
const noSubscribe = () => () => {};

export function BookingClient({ job: initialJob, jobs, name: initialName, email: initialEmail, company }: {
  job: BookingJob | null;
  jobs: BookingJob[];
  name: string;
  email: string;
  company: string;
}) {
  const info = useSyncExternalStore(noSubscribe, readClientInfo, () => null);
  useEffect(() => () => void (clientInfo = null), []); // fresh "now" on the next visit

  const [tzChoice, setTzChoice] = useState<string | null>(null);
  const tz = tzChoice ?? info?.zone ?? null;
  const zones = useMemo(() => (info ? allZones(info.zone, info.now) : []), [info]);
  const todayKey = info && tz ? dayKey(info.now, tz) : "";
  const limits = info && tz ? { min: monthIndex(monthOf(info.now, tz)), max: monthIndex(monthOf(info.now + 31 * DAY, tz)) } : null;
  const [monthChoice, setMonth] = useState<Month | null>(null);
  const month = monthChoice ?? (info && tz ? monthOf(info.now, tz) : null);

  const [result, setResult] = useState<SlotResult | null>(null);
  const [reload, setReload] = useState(0);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<number | null>(null);

  const [jobId, setJobId] = useState(initialJob?.id ?? "");
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState("");
  const [resume, setResume] = useState<File | null>(null);
  const [resumeErr, setResumeErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [durationMin, setDurationMin] = useState(30);

  const [booking, setBooking] = useState<"idle" | "checking" | "saving" | "done">("idle");
  const [bookErr, setBookErr] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<ConfirmedBooking | null>(null);

  const job = jobs.find((j) => j.id === jobId) ?? initialJob;

  // Fetch free slots for the visible month (padded a day either side so every time zone is covered).
  const fetchKey = month && jobId ? `${jobId}-${month.y}-${month.m}-${reload}` : null;
  useEffect(() => {
    if (!month || !fetchKey) return;
    const ctrl = new AbortController();
    const from = new Date(Date.UTC(month.y, month.m, 1) - DAY).toISOString();
    const to = new Date(Date.UTC(month.y, month.m + 1, 1) + DAY).toISOString();
    fetch(`/api/scheduling/available-slots?${new URLSearchParams({ jobId, from, to })}`, { cache: "no-store", signal: ctrl.signal })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as { slots?: string[]; durationMin?: number; error?: string };
        if (!r.ok || !d.slots) throw new Error(d.error ?? "Couldn't load available times.");
        if (d.durationMin) setDurationMin(d.durationMin);
        setResult({ key: fetchKey, slots: d.slots.map((s) => Date.parse(s)), error: null });
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setResult({ key: fetchKey, slots: [], error: e.message || "Couldn't load available times." });
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fetchKey already encodes job + month
  }, [fetchKey]);

  const loading = !!fetchKey && (!result || result.key !== fetchKey);
  const slotsByDay = useMemo(() => {
    const map = new Map<string, number[]>();
    if (!tz || loading || !result) return map;
    for (const t of result.slots) {
      const k = dayKey(t, tz);
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    return map;
  }, [result, tz, loading]);

  const fmt = useMemo(() => {
    if (!tz) return null;
    return {
      time: new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }),
      date: new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric", year: "numeric" }),
      dayHead: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }),
      month: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }),
    };
  }, [tz]);

  const zoneLabel = zones.find((z) => z.id === tz)?.label ?? tz ?? "";
  const daySlots = day ? (slotsByDay.get(day) ?? []) : [];
  const phoneOk = !phone.trim() || PHONE.test(phone.trim());
  const detailsOk = name.trim().length >= 2 && EMAIL.test(email.trim()) && phoneOk && !resumeErr;
  const canConfirm = slot !== null && !!job && !!tz && detailsOk && booking === "idle";

  function pickResume(f: File | null) {
    setResumeErr(null);
    setBookErr(null);
    if (f && !/\.(pdf|docx|txt)$/i.test(f.name)) {
      setResumeErr("Please choose a PDF, DOCX or TXT file.");
      f = null;
    } else if (f && f.size > RESUME_MAX) {
      setResumeErr("This file is larger than 5 MB.");
      f = null;
    }
    setResume(f);
    if (!f && fileRef.current) fileRef.current.value = "";
  }

  function changeMonth(delta: number) {
    if (!month) return;
    const i = monthIndex(month) + delta;
    setMonth({ y: Math.floor(i / 12), m: i % 12 });
    setDay(null);
    setSlot(null);
    setBookErr(null);
  }

  function changeZone(next: string) {
    setTzChoice(next);
    if (slot !== null) {
      setDay(dayKey(slot, next));
      setMonth(monthOf(slot, next));
    } else setDay(null);
  }

  async function confirm() {
    if (!canConfirm || slot === null || !job || !tz) return;
    setBookErr(null);
    const at = new Date(slot).toISOString();

    // 1) Re-check that the slot is still free (the server checks again, atomically, when saving).
    setBooking("checking");
    try {
      const r = await fetch(`/api/scheduling/available-slots?${new URLSearchParams({ jobId: job.id, from: at, to: new Date(slot + 60_000).toISOString() })}`, { cache: "no-store" });
      const d = (await r.json()) as { slots?: string[] };
      if (r.ok && d.slots && !d.slots.some((s) => Date.parse(s) === slot)) {
        setBooking("idle");
        setSlot(null);
        setReload((n) => n + 1);
        setBookErr("That time is no longer available. Please choose another slot.");
        return;
      }
    } catch {
      // Fall through: the booking request below is the authoritative check.
    }

    // 2) Book it. The server validates the slot again, atomically, before saving.
    setBooking("saving");
    try {
      const body = new FormData();
      body.set("jobId", job.id);
      body.set("name", name.trim());
      body.set("email", email.trim());
      body.set("phone", phone.trim());
      body.set("timezone", tz);
      body.set("scheduledAt", at);
      if (resume) body.set("resume", resume);
      const r = await fetch("/api/interviews", { method: "POST", body });
      const d = (await r.json().catch(() => ({}))) as Partial<ConfirmedBooking> & { id?: string; error?: string; code?: string };
      if (!r.ok || !d.id || !d.scheduledAt) {
        setBooking("idle");
        if (d.code === "slot_taken" || d.code === "invalid_slot") {
          setSlot(null);
          setReload((n) => n + 1);
        }
        if (d.code === "resume_required" || d.code === "invalid_resume") setResumeErr(d.error ?? "Please upload your resume.");
        setBookErr(d.error ?? "Couldn't book the interview. Please try again.");
        return;
      }
      // Saved on the server → show the confirmation right here (no redirect).
      setBooking("done");
      setConfirmed({
        id: d.id,
        scheduledAt: d.scheduledAt,
        durationMin: d.durationMin ?? durationMin,
        timezone: d.timezone ?? tz,
        jobTitle: d.jobTitle ?? job.title,
        name: d.name ?? name.trim(),
        email: d.email ?? email.trim(),
        emailStatus: d.emailStatus ?? "pending",
      });
      setReload((n) => n + 1); // the booked slot disappears from the calendar
    } catch {
      setBooking("idle");
      setBookErr("Network error — check your connection and try again. If you received a confirmation email, your interview is booked.");
    }
  }

  // ----- calendar grid -----
  const cells: (number | null)[] = [];
  if (month) {
    const lead = new Date(Date.UTC(month.y, month.m, 1)).getUTCDay();
    const days = new Date(Date.UTC(month.y, month.m + 1, 0)).getUTCDate();
    for (let i = 0; i < lead; i++) cells.push(null);
    for (let d = 1; d <= days; d++) cells.push(d);
  }

  return (
    <main className="min-h-screen w-full bg-white px-4 py-8 text-slate-900 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <div className="text-center">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Schedule Your AI Interview</h1>
          <p className="mt-2 text-slate-500">Choose a convenient date and time for your AI-powered interview.</p>
        </div>

        <div className="mt-8 grid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_8px_40px_-12px_rgba(30,64,175,0.15)] lg:grid-cols-[320px_1fr]">
          {/* ---------- Left: interview details ---------- */}
          <section className="border-b border-slate-200 p-6 sm:p-8 lg:border-b-0 lg:border-r">
            <div className="flex items-center gap-3">
              <AiLogo />
              <div>
                {company && <p className="text-sm font-semibold text-slate-900">{company}</p>}
                <p className={company ? "text-xs text-slate-500" : "text-sm font-semibold text-slate-900"}>{job ? job.team : "AI Interview"}</p>
              </div>
            </div>
            <p className="mt-5 text-sm font-medium text-slate-500">AI Interview</p>
            {job ? (
              <h2 className="mt-1 text-2xl font-bold leading-tight">{job.title} Interview</h2>
            ) : (
              <label className="mt-2 block">
                <span className="text-sm font-semibold">Which role is this interview for?</span>
                <select value={jobId} onChange={(e) => { setJobId(e.target.value); setDay(null); setSlot(null); setBookErr(null); }} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100">
                  <option value="">Select a role…</option>
                  {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
                </select>
              </label>
            )}

            <ul className="mt-5 space-y-3 text-sm text-slate-600">
              <li className="flex items-center gap-3"><IconVideo width={18} height={18} className="text-blue-600" />{INTERVIEW_TYPE}</li>
              <li className="flex items-center gap-3"><IconClock width={18} height={18} className="text-blue-600" />{durationMin} minutes</li>
              <li className="flex items-center gap-3"><IconBrain width={18} height={18} className="text-blue-600" />Questions based on the job description</li>
            </ul>

            <p className="mt-5 text-sm leading-relaxed text-slate-600">
              {job ? `${job.summary} ` : ""}An AI interviewer asks questions about this role, and follows up on your answers.
              You&apos;ll need a quiet room, a camera, a microphone and a desktop browser (Chrome, Edge or Firefox).
            </p>
            {job && job.skills.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {job.skills.map((s) => <span key={s} className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">{s}</span>)}
              </div>
            )}
          </section>

          {/* ---------- Right: calendar, times, summary ---------- */}
          <section className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Select a date &amp; time</h2>
              <label className="flex min-w-0 items-center gap-2 text-sm text-slate-600">
                <span className="shrink-0">Time zone</span>
                <select
                  value={tz ?? ""}
                  onChange={(e) => changeZone(e.target.value)}
                  disabled={!tz}
                  className="w-full max-w-[260px] truncate rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  aria-label="Time zone"
                >
                  {zones.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
                </select>
              </label>
            </div>

            <div className="mt-6 grid gap-8 md:grid-cols-[1fr_220px]">
              {/* Calendar */}
              <div>
                <div className="flex items-center justify-between">
                  <button type="button" onClick={() => changeMonth(-1)} disabled={!month || !limits || monthIndex(month) <= limits.min} className="grid h-9 w-9 place-items-center rounded-full text-blue-600 transition hover:bg-blue-50 disabled:text-slate-300 disabled:hover:bg-transparent" aria-label="Previous month">‹</button>
                  <p className="font-semibold">{month && fmt ? fmt.month.format(Date.UTC(month.y, month.m, 1)) : " "}</p>
                  <button type="button" onClick={() => changeMonth(1)} disabled={!month || !limits || monthIndex(month) >= limits.max} className="grid h-9 w-9 place-items-center rounded-full text-blue-600 transition hover:bg-blue-50 disabled:text-slate-300 disabled:hover:bg-transparent" aria-label="Next month">›</button>
                </div>

                <div className="mt-4 grid grid-cols-7 text-center text-xs font-medium uppercase tracking-wide text-slate-400">
                  {WEEKDAYS.map((w) => <span key={w} className="py-1">{w}</span>)}
                </div>
                <div className={`mt-1 grid grid-cols-7 gap-1 transition-opacity ${loading ? "opacity-40" : ""}`}>
                  {cells.map((d, i) => {
                    if (d === null || !month) return <span key={`e${i}`} />;
                    const k = keyOf(month.y, month.m, d);
                    const available = slotsByDay.has(k);
                    const selected = day === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        disabled={!available}
                        onClick={() => { setDay(k); setSlot(null); setBookErr(null); }}
                        aria-pressed={selected}
                        aria-label={`${k}${available ? ", available" : ", unavailable"}`}
                        className={`relative mx-auto grid aspect-square w-full max-w-11 place-items-center rounded-full text-sm transition ${
                          selected
                            ? "bg-blue-600 font-semibold text-white shadow-md shadow-blue-600/30"
                            : available
                              ? "bg-blue-50 font-semibold text-blue-700 hover:bg-blue-100"
                              : "cursor-default text-slate-300"
                        }`}
                      >
                        {d}
                        {k === todayKey && <span className={`absolute bottom-1 h-1 w-1 rounded-full ${selected ? "bg-white" : "bg-blue-600"}`} />}
                      </button>
                    );
                  })}
                </div>

                {loading && <p className="mt-4 flex items-center gap-2 text-sm text-slate-500"><Spinner /> Loading available times…</p>}
                {!loading && result?.error && (
                  <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    {result.error}{" "}
                    <button type="button" onClick={() => setReload((n) => n + 1)} className="font-semibold underline">Try again</button>
                  </div>
                )}
                {!jobId && <p className="mt-4 text-sm text-slate-500">Choose the role first to see open times.</p>}
                {jobId && !loading && !result?.error && slotsByDay.size === 0 && (
                  <p className="mt-4 text-sm text-slate-500">No open times this month. Try the next month.</p>
                )}
              </div>

              {/* Time slots */}
              <div>
                <p className="font-semibold">{day && fmt ? fmt.dayHead.format(Date.parse(`${day}T12:00:00Z`)) : "Available times"}</p>
                {!day ? (
                  <p className="mt-3 text-sm text-slate-500">Select a highlighted date to see open times.</p>
                ) : (
                  <div className="mt-3 grid max-h-[340px] grid-cols-2 gap-2 overflow-y-auto pr-1 md:grid-cols-1">
                    {daySlots.map((t) => {
                      const on = slot === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => { setSlot(t); setBookErr(null); }}
                          aria-pressed={on}
                          className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${on ? "border-blue-600 bg-blue-600 text-white shadow-md shadow-blue-600/25" : "border-blue-200 text-blue-700 hover:border-blue-500 hover:bg-blue-50"}`}
                        >
                          {fmt?.time.format(t)}
                        </button>
                      );
                    })}
                    {daySlots.length === 0 && <p className="text-sm text-slate-500">No open times on this date.</p>}
                  </div>
                )}
              </div>
            </div>

            {/* Booking summary */}
            <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50/60 p-5">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Booking summary</h3>
              <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
                <Row label="Interview date" value={slot !== null && fmt ? fmt.date.format(slot) : "—"} />
                <Row label="Selected time" value={slot !== null && fmt ? `${fmt.time.format(slot)} – ${fmt.time.format(slot + durationMin * 60_000)}` : "—"} />
                <Row label="Time zone" value={zoneLabel || "—"} />
                <Row label="Duration" value={`${durationMin} minutes`} />
                <Row label="Interview type" value={INTERVIEW_TYPE} />
              </dl>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <Field label="Full name" required>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" autoComplete="name" maxLength={80} className={INPUT} />
                </Field>
                <Field label="Email" required hint="Your joining link is sent here.">
                  <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" type="email" autoComplete="email" maxLength={120} className={INPUT} />
                </Field>
                <Field label="Phone" hint="Optional" error={phoneOk ? null : "Enter a valid phone number or leave it empty."}>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" type="tel" autoComplete="tel" maxLength={32} className={INPUT} />
                </Field>
                <Field label="Resume" hint="PDF or DOCX, max 5 MB. Skip if you already submitted it with your application." error={resumeErr}>
                  <div className="flex items-center gap-2">
                    <span className="relative flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-600 transition focus-within:ring-4 focus-within:ring-blue-100 hover:border-blue-400 hover:bg-blue-50/40">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-blue-600" aria-hidden><path d="M12 16V4m0 0l-4 4m4-4l4 4M4 20h16" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      <span className="truncate">{resume ? resume.name : "Upload resume"}</span>
                      <input ref={fileRef} type="file" accept={RESUME_TYPES} aria-label="Upload resume" className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => pickResume(e.target.files?.[0] ?? null)} />
                    </span>
                    {resume && <button type="button" onClick={(e) => { e.preventDefault(); pickResume(null); }} className="rounded-lg px-2 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100" aria-label="Remove resume">Remove</button>}
                  </div>
                </Field>
              </div>

              {bookErr && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{bookErr}</p>}

              <button
                type="button"
                onClick={confirm}
                disabled={!canConfirm}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300 disabled:shadow-none sm:ml-auto sm:w-auto"
              >
                {booking === "checking" || booking === "saving" ? <><Spinner light /> {booking === "checking" ? "Checking availability…" : "Booking…"}</> : booking === "done" ? "Interview booked ✓" : "Book Interview"}
              </button>
              {!canConfirm && booking === "idle" && (
                <p className="mt-2 text-right text-xs text-slate-400">
                  {!job ? "Choose a role" : slot === null ? "Pick a date and time" : !detailsOk ? "Enter your name and email, and fix the highlighted fields" : ""}
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
      {confirmed && <BookingConfirmedModal booking={confirmed} onClose={() => { setConfirmed(null); setBooking("idle"); setSlot(null); setDay(null); }} />}
    </main>
  );
}

const INPUT = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100";

function Field({ label, hint, error, required, children }: { label: string; hint?: string; error?: string | null; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-xs font-semibold text-slate-600">{label}{required && <span className="text-blue-600"> *</span>}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-red-600">{error}</span> : hint ? <span className="mt-1 block text-xs text-slate-400">{hint}</span> : null}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className="mt-0.5 font-medium text-slate-800">{value}</dd>
    </div>
  );
}

function Spinner({ light }: { light?: boolean }) {
  return <span className={`h-4 w-4 animate-spin rounded-full border-2 ${light ? "border-white/40 border-t-white" : "border-blue-200 border-t-blue-600"}`} />;
}

function AiLogo() {
  return (
    <span className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-md shadow-blue-600/30" aria-label="AI Interview">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 3l1.8 4.6L18.5 9.5l-4.7 1.9L12 16l-1.8-4.6L5.5 9.5l4.7-1.9z" />
        <path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
      </svg>
    </span>
  );
}
