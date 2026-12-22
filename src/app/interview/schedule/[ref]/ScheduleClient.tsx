"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ApplicationView } from "@/lib/application";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

const DAY = 86_400_000;
const HORIZON_DAYS = 31;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Month = { y: number; m: number }; // m: 0–11
type SlotResult = { key: string; slots: number[]; error: string | null };
type Confirmed = { startsAt: string; durationMin: number; timezone: string; email?: string; emailSent?: boolean; joinPath?: string | null; rescheduledCount?: number };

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

// Browser-only values, read once per mount (not computable during server prerender).
type ClientInfo = { zone: string; now: number };
let clientInfo: ClientInfo | null = null;
const readClientInfo = () => (clientInfo ??= { zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", now: Date.now() });
const noSubscribe = () => () => {};

export function ScheduleClient({ reference, view, startChanging = false }: { reference: string; view: ApplicationView; startChanging?: boolean }) {
  const info = useSyncExternalStore(noSubscribe, readClientInfo, () => null);
  useEffect(() => () => void (clientInfo = null), []);

  const tz = info?.zone ?? null; // the candidate's own time zone; times are stored in UTC
  const jobId = view.job.id;
  const todayKey = info && tz ? dayKey(info.now, tz) : "";
  const limits = info && tz ? { min: monthIndex(monthOf(info.now, tz)), max: monthIndex(monthOf(info.now + HORIZON_DAYS * DAY, tz)) } : null;
  const [monthChoice, setMonth] = useState<Month | null>(null);
  const month = monthChoice ?? (info && tz ? monthOf(info.now, tz) : null);

  const [result, setResult] = useState<SlotResult | null>(null);
  const [reload, setReload] = useState(0);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [durationMin, setDurationMin] = useState(30);
  const [joining, setJoining] = useState(false); // "Join now" is connecting (shown on its own button, not on Schedule Interview)
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<Confirmed | null>(
    view.booking ? { startsAt: view.booking.startsAt, durationMin: view.booking.durationMin, timezone: view.booking.timezone, rescheduledCount: view.booking.rescheduledCount } : null,
  );
  const [popup, setPopup] = useState(false);

  const [changing, setChanging] = useState(startChanging && !!view.booking && view.booking.rescheduledCount < 1 && view.booking.status === "scheduled"); // choosing a new time for an already booked interview
  // A candidate can move an upcoming interview once only.
  const canChange = !!confirmed && (confirmed.rescheduledCount ?? 0) < 1 && (!view.booking || view.booking.status === "scheduled");
  const usedChange = !!confirmed && (confirmed.rescheduledCount ?? 0) >= 1;

  const canPick = view.eligible && (!confirmed || changing);

  // Slots for the visible month, fetched from the backend (padded a day either side to cover every time zone).
  const fetchKey = canPick && month ? `${jobId}-${month.y}-${month.m}-${reload}` : null;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fetchKey already encodes job + month + reload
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
      time: new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", minute: "2-digit" }),
      date: new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric", year: "numeric" }),
      dayHead: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }),
      month: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }),
    };
  }, [tz]);

  const daySlots = day ? (slotsByDay.get(day) ?? []) : [];
  const canSubmit = canPick && slot !== null && !!day && !saving && !!tz;

  function changeMonth(delta: number) {
    if (!month) return;
    const i = monthIndex(month) + delta;
    setMonth({ y: Math.floor(i / 12), m: i % 12 });
    setDay(null);
    setSlot(null);
    setError(null);
  }

  async function submit() {
    if (!canSubmit || slot === null || !tz) return;
    setError(null);
    setSaving(true);
    try {
      const r = await fetch(`/api/applications/${encodeURIComponent(reference)}/${changing ? "reschedule" : "schedule"}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ startsAt: new Date(slot).toISOString(), timezone: tz }),
      });
      const d = (await r.json().catch(() => ({}))) as { startsAt?: string; durationMin?: number; timezone?: string; email?: string; emailSent?: boolean; joinPath?: string | null; rescheduledCount?: number; error?: string; code?: string };
      if (!r.ok || !d.startsAt) {
        if (d.code === "slot_taken" || d.code === "invalid_slot" || d.code === "slot_unavailable") {
          setSlot(null);
          setReload((n) => n + 1); // refresh so the taken slot disappears
        }
        setError(d.error ?? "Couldn't book the interview. Please try again.");
        return;
      }
      setConfirmed({ startsAt: d.startsAt, durationMin: d.durationMin ?? durationMin, timezone: d.timezone ?? tz, email: d.email, emailSent: d.emailSent, joinPath: d.joinPath, rescheduledCount: changing ? (d.rescheduledCount ?? 1) : 0 });
      setChanging(false);
      setDay(null);
      setSlot(null);
      setPopup(true);
    } catch {
      setError("Network error — please check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  // "Join now": books the interview for this very moment and opens the joining page straight away.
  async function joinNow() {
    if (!tz || saving || joining) return;
    setError(null);
    setJoining(true);
    try {
      const r = await fetch(`/api/applications/${encodeURIComponent(reference)}/schedule`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ instant: true, timezone: tz }),
      });
      const d = (await r.json().catch(() => ({}))) as { joinPath?: string | null; error?: string };
      if (!r.ok || !d.joinPath) {
        setError(d.error ?? "Couldn't start the interview. Please try again.");
        setJoining(false);
        return;
      }
      window.location.href = d.joinPath;
    } catch {
      setError("Network error — please check your connection and try again.");
      setJoining(false);
    }
  }

  const cells: (number | null)[] = [];
  if (month) {
    const lead = (new Date(Date.UTC(month.y, month.m, 1)).getUTCDay() + 6) % 7; // weeks start on Monday
    const days = new Date(Date.UTC(month.y, month.m + 1, 0)).getUTCDate();
    for (let i = 0; i < lead; i++) cells.push(null);
    for (let d = 1; d <= days; d++) cells.push(d);
  }

  const bookedText = confirmed && fmt ? `${fmt.date.format(Date.parse(confirmed.startsAt))} at ${fmt.time.format(Date.parse(confirmed.startsAt))}` : "";

  return (
    <div className="min-h-screen bg-gradient-to-b from-white via-[#f8f6ff] to-[#efeaff] text-ink">
      <Header />
      <main className="mx-auto grid max-w-[1120px] gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[280px_1fr] lg:items-start lg:gap-10 lg:py-12">
        <div className="order-2 lg:sticky lg:top-6 lg:order-1"><Sidebar view={view} /></div>

        <section className="order-1 min-w-0 lg:order-2">
          <div className="flex flex-col items-center text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-100 text-brand-600 shadow-sm ring-8 ring-brand-50">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18M9 15l2 2 4-4" /></svg>
            </span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Schedule {view.roundLabel}</h1>
            <p className="mt-1.5 text-sm text-ink/60 sm:text-base">Choose a convenient date and time for your AI interview{view.round === "hr" ? " with HR" : ""}.</p>
          </div>

          {!view.eligible && (
            <div
              className={`mt-6 rounded-2xl border p-5 text-sm ${view.screening.decision === "not_matched" ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}
              role="status"
            >
              {view.screening.decision === "not_matched"
                ? "Thank you for applying. Your resume does not match the requirements of this role, so we can't take your application forward to the interview."
                : "Your application is under HR review. You will be invited to schedule an interview if you are shortlisted."}
            </div>
          )}

          {view.eligible && confirmed && !changing && (
            <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900" role="status">
              <p className="font-semibold">Your interview is scheduled.</p>
              <p className="mt-1">{bookedText || "Loading…"}</p>
              <p className="mt-1 text-emerald-800/80">{confirmed.email ? (confirmed.emailSent ? `A confirmation email was sent to ${confirmed.email}.` : `We will email your joining link to ${confirmed.email}.`) : "Check your email for the details and your joining link."}</p>
              {confirmed.joinPath && <a href={confirmed.joinPath} className="mt-3 inline-flex rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">Join now</a>}
              {canChange && (
                <div className="mt-4 border-t border-emerald-200 pt-3">
                  <button type="button" onClick={() => { setChanging(true); setError(null); }} className="rounded-lg border border-emerald-300 bg-white px-4 py-2 font-semibold text-emerald-800 transition hover:bg-emerald-100">Reschedule</button>
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /></svg>You can reschedule only once. A new joining link will be emailed to you.</p>
                </div>
              )}
              {usedChange && <p className="mt-3 inline-flex rounded-md bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">You have already used your one reschedule, so this time can&apos;t be changed again.</p>}
            </div>
          )}

          {canPick && changing && confirmed && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-amber-400 bg-amber-50 p-5 text-sm text-amber-950 shadow-[0_10px_30px_-18px_rgba(217,119,6,0.7)]" role="alert">
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-400 text-white" aria-hidden>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /></svg>
                </span>
                <div>
                  <p className="text-base font-bold">You can reschedule only ONCE</p>
                  <p className="mt-0.5">After you confirm a new time it cannot be changed again, so please pick carefully. Your current time: <b>{bookedText}</b>.</p>
                </div>
              </div>
              <button type="button" onClick={() => { setChanging(false); setDay(null); setSlot(null); setError(null); }} className="rounded-lg border border-amber-400 bg-white px-4 py-2 font-semibold hover:bg-amber-100">Keep current time</button>
            </div>
          )}

          {canPick && (
            <>
              <div className="mt-8 grid gap-5 md:grid-cols-2">
                {/* Calendar card */}
                <div className="rounded-2xl border border-brand-100 bg-white p-6 shadow-[0_14px_40px_-22px_rgba(87,52,240,0.45)]">
                  <div className="flex items-center justify-between">
                    <button type="button" onClick={() => changeMonth(-1)} disabled={!month || !limits || monthIndex(month) <= limits.min} className="grid h-9 w-9 place-items-center rounded-full text-brand-600 transition hover:bg-brand-50 disabled:text-ink/20 disabled:hover:bg-transparent" aria-label="Previous month">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 6l-6 6 6 6" /></svg>
                    </button>
                    <h2 className="font-bold" aria-live="polite">{month && fmt ? fmt.month.format(Date.UTC(month.y, month.m, 1)) : " "}</h2>
                    <button type="button" onClick={() => changeMonth(1)} disabled={!month || !limits || monthIndex(month) >= limits.max} className="grid h-9 w-9 place-items-center rounded-full text-brand-600 transition hover:bg-brand-50 disabled:text-ink/20 disabled:hover:bg-transparent" aria-label="Next month">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-7 text-center text-xs font-medium text-ink/55">
                    {WEEKDAYS.map((w) => <span key={w} className="py-1">{w}</span>)}
                  </div>
                  <div className={`mt-1 grid grid-cols-7 gap-1 transition-opacity ${loading ? "opacity-40" : ""}`}>
                    {cells.map((d, i) => {
                      if (d === null || !month) return <span key={`e${i}`} />;
                      const k = keyOf(month.y, month.m, d);
                      const available = slotsByDay.has(k) && k >= todayKey;
                      const selected = day === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          disabled={!available}
                          onClick={() => { setDay(k); setSlot(null); setError(null); }}
                          aria-pressed={selected}
                          aria-label={`${k}${available ? ", available" : ", unavailable"}`}
                          className={`relative mx-auto grid aspect-square w-full max-w-11 place-items-center rounded-lg text-sm transition ${
                            selected ? "bg-brand-600 font-semibold text-white shadow-md shadow-brand-600/30" : available ? "font-medium text-ink hover:bg-brand-50" : "cursor-not-allowed text-ink/25"
                          }`}
                        >
                          {d}
                          {k === todayKey && !selected && <span className="absolute inset-0 rounded-lg ring-1 ring-brand-300" />}
                        </button>
                      );
                    })}
                  </div>

                  {loading && <p className="mt-4 flex items-center gap-2 text-sm text-ink/55"><Spinner /> Loading available times…</p>}
                  {!loading && result?.error && (
                    <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                      {result.error}{" "}
                      <button type="button" onClick={() => setReload((n) => n + 1)} className="font-semibold underline">Try again</button>
                    </div>
                  )}
                  {!loading && result && !result.error && slotsByDay.size === 0 && (
                    <p className="mt-4 text-sm text-ink/55">No open times this month. Try the next month.</p>
                  )}
                </div>

                {/* Time slots card */}
                <div className="rounded-2xl border border-brand-100 bg-white p-6 shadow-[0_14px_40px_-22px_rgba(87,52,240,0.45)]">
                  <h2 className="flex items-center gap-2 font-bold"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="text-brand-600" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>Available Time Slots</h2>
                  <p className="mt-0.5 text-sm text-ink/55">
                    {day && fmt ? fmt.dayHead.format(Date.parse(`${day}T12:00:00Z`)) : "Select a highlighted date"}
                    {tz && <span className="block text-xs text-ink/40">Times shown in {tz.replace(/_/g, " ")} · {durationMin} min</span>}
                  </p>
                  {!day ? (
                    <div className="mt-5 flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-brand-200 bg-brand-50/50 px-4 text-center">
                      <span className="grid h-11 w-11 place-items-center rounded-full bg-white text-brand-500 shadow-sm"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18" /></svg></span>
                      <p className="mt-3 text-sm font-medium text-ink/70">Pick a date to see the open times.</p>
                    </div>
                  ) : (
                    <div className="mt-4 grid max-h-[330px] animate-fade-up grid-cols-2 gap-2.5 overflow-y-auto pr-1">
                      {daySlots.map((t) => {
                        const on = slot === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => { setSlot(t); setError(null); }}
                            aria-pressed={on}
                            className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm font-medium transition ${on ? "border-brand-600 bg-brand-600 text-white shadow-md shadow-brand-600/25" : "border-ink/15 bg-white text-ink hover:border-brand-500 hover:bg-brand-50"}`}
                          >
                            {fmt?.time.format(t)}
                            {on && <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="10" fill="white" stroke="none" /><path d="M7.5 12.5l3 3 6-6.5" stroke="#5734f0" /></svg>}
                          </button>
                        );
                      })}
                      {daySlots.length === 0 && <p className="col-span-2 text-sm text-ink/55">No open times on this date.</p>}
                    </div>
                  )}
                </div>
              </div>

              {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

              <p className={`mx-auto mt-6 max-w-xl rounded-xl border px-4 py-2.5 text-center text-sm transition ${slot !== null && fmt ? "border-brand-200 bg-brand-50 font-medium text-brand-800" : "border-transparent text-ink/45"}`}>
                {slot !== null && fmt ? `${fmt.date.format(slot)} · ${fmt.time.format(slot)} – ${fmt.time.format(slot + durationMin * 60_000)}` : "Select a date and a time to continue."}
              </p>

              {changing && <p className="mx-auto mt-3 max-w-xl rounded-lg bg-amber-100 px-3 py-2 text-center text-xs font-semibold text-amber-900">This uses your only reschedule. You will not be able to change the time again.</p>}
              <button
                type="button"
                onClick={submit}
                disabled={!canSubmit}
                className="mx-auto mt-3 flex w-full max-w-xl items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-brand-600 to-brand-700 px-6 py-3.5 text-base font-semibold text-white shadow-lg shadow-brand-600/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:from-brand-300 disabled:to-brand-300 disabled:shadow-none"
              >
                {saving ? <><Spinner light /> {changing ? "Changing…" : "Scheduling…"}</> : <><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18M9 15l2 2 4-4" /></svg>{changing ? "Confirm new time" : "Schedule Interview"}</>}
              </button>
              {!changing && (
                <button
                  type="button"
                  onClick={joinNow}
                  disabled={saving || joining || !tz}
                  className="mx-auto mt-3 flex w-full max-w-xl items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 py-3.5 text-center text-base font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {joining ? <><Spinner light /> Connecting to call…</> : "Join now"}
                </button>
              )}
            </>
          )}
        </section>
      </main>

      {popup && confirmed && fmt && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-labelledby="done-title">
          <div className="w-full max-w-sm rounded-3xl bg-white p-7 text-center shadow-2xl">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-600">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            </span>
            <h2 id="done-title" className="mt-4 text-xl font-bold">{(confirmed.rescheduledCount ?? 0) > 0 ? "Your Interview Has Been Rescheduled!" : "Your Interview Has Been Scheduled!"}</h2>
            <p className="mt-3 text-sm font-semibold text-ink">{fmt.date.format(Date.parse(confirmed.startsAt))}</p>
            <p className="text-sm text-ink/70">{fmt.time.format(Date.parse(confirmed.startsAt))} – {fmt.time.format(Date.parse(confirmed.startsAt) + confirmed.durationMin * 60_000)}</p>
            <p className="mt-1 text-xs text-ink/45">{confirmed.timezone.replace(/_/g, " ")}</p>
            {confirmed.email && (
              <p className="mt-4 rounded-lg bg-brand-50 px-3 py-2 text-xs text-ink/70">
                {confirmed.emailSent ? "Confirmation sent to " : "Your joining link will be emailed to "}<span className="font-semibold text-ink">{confirmed.email}</span>
              </p>
            )}
            {confirmed.joinPath && (
              <a href={confirmed.joinPath} className="mt-4 block rounded-xl bg-emerald-600 py-3 font-semibold text-white shadow-sm transition hover:bg-emerald-700">
                Join now <span className="block text-[11px] font-normal text-white/80">Opens 10 minutes before your start time</span>
              </a>
            )}
            <button autoFocus type="button" onClick={() => setPopup(false)} className="mt-3 w-full rounded-xl border border-brand-200 py-2.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50">Got it</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Spinner({ light }: { light?: boolean }) {
  return <span className={`h-4 w-4 animate-spin rounded-full border-2 ${light ? "border-white/40 border-t-white" : "border-brand-200 border-t-brand-600"}`} />;
}
