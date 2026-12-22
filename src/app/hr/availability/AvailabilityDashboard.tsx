"use client";

import { useCallback, useEffect, useState } from "react";

type JobOption = { id: string; title: string };
type Rule = { kind: "weekly" | "date"; weekday: number | null; date: string | null; start: string; end: string };
type Blocked = { id: string; date: string; reason: string };
type Availability = {
  id: string;
  job_id: string | null;
  job_title: string | null;
  title: string;
  timezone: string;
  duration_minutes: number;
  slot_interval_minutes: number;
  buffer_minutes: number;
  max_per_day: number | null;
  min_notice_minutes: number;
  booking_window_days: number;
  is_active: boolean;
  rules: Rule[];
  blocked_dates: Blocked[];
  upcoming_slots: number;
  next_slot: string | null;
  upcoming_bookings: number;
};
type Data = { availability: Availability[]; global_blocked_dates: Blocked[] };

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DURATIONS = [15, 30, 45, 60];
type Range = { start: string; end: string };
type Form = {
  id: string | null;
  jobId: string;
  title: string;
  timezone: string;
  duration: number;
  interval: string; // "" = same as duration
  buffer: number;
  maxPerDay: string;
  noticeHours: number;
  windowDays: number;
  active: boolean;
  weekly: Range[][]; // index 0 = Monday; empty = unavailable
  custom: { date: string; start: string; end: string }[];
  blocked: { date: string; reason: string }[];
};

const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const zones = () => {
  const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  return list.includes("UTC") ? list : ["UTC", ...list];
};

function blankForm(zone = localZone(), duration = 30): Form {
  return {
    id: null, jobId: "", title: "", timezone: zone, duration, interval: "", buffer: 0, maxPerDay: "", noticeHours: 2, windowDays: 30, active: true,
    weekly: DAYS.map((_, i) => (i < 5 ? [{ start: "10:00", end: "17:00" }] : [])),
    custom: [], blocked: [],
  };
}

function toForm(a: Availability): Form {
  const weekly: Range[][] = DAYS.map(() => []);
  for (const r of a.rules) if (r.kind === "weekly" && r.weekday !== null) weekly[r.weekday].push({ start: r.start, end: r.end });
  return {
    id: a.id, jobId: a.job_id ?? "", title: a.title, timezone: a.timezone, duration: a.duration_minutes,
    interval: a.slot_interval_minutes === a.duration_minutes ? "" : String(a.slot_interval_minutes),
    buffer: a.buffer_minutes, maxPerDay: a.max_per_day ? String(a.max_per_day) : "", noticeHours: a.min_notice_minutes / 60, windowDays: a.booking_window_days, active: a.is_active,
    weekly,
    custom: a.rules.filter((r) => r.kind === "date" && r.date).map((r) => ({ date: r.date as string, start: r.start, end: r.end })),
    blocked: a.blocked_dates.map((b) => ({ date: b.date, reason: b.reason })),
  };
}

function toBody(f: Form) {
  const rules = [
    ...f.weekly.flatMap((ranges, day) => ranges.map((r) => ({ kind: "weekly", weekday: day, start: r.start, end: r.end }))),
    ...f.custom.filter((c) => c.date).map((c) => ({ kind: "date", date: c.date, start: c.start, end: c.end })),
  ];
  return {
    job_id: f.jobId || null,
    title: f.title.trim(),
    timezone: f.timezone,
    duration_minutes: f.duration,
    slot_interval_minutes: f.interval ? Number(f.interval) : null,
    buffer_minutes: f.buffer,
    max_per_day: f.maxPerDay ? Number(f.maxPerDay) : null,
    min_notice_minutes: Math.round(f.noticeHours * 60),
    booking_window_days: f.windowDays,
    is_active: f.active,
    rules,
    blocked_dates: f.blocked.filter((b) => b.date).map((b) => ({ date: b.date, reason: b.reason.trim() })),
  };
}

type Resp = { ok: boolean; status: number; data: Record<string, unknown> & { error?: string } };
async function api(method: string, url: string, body?: unknown): Promise<Resp> {
  try {
    const r = await fetch(url, { method, cache: "no-store", headers: body !== undefined ? { "Content-Type": "application/json" } : undefined, body: body !== undefined ? JSON.stringify(body) : undefined });
    return { ok: r.ok, status: r.status, data: (await r.json().catch(() => ({}))) as Resp["data"] };
  } catch {
    return { ok: false, status: 0, data: { error: "Network error. Check your connection and try again." } };
  }
}

const field = "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/15";
const btn = "rounded-full px-4 py-2 text-sm font-semibold transition disabled:opacity-50";
const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export function AvailabilityDashboard({ jobs, defaultZone, defaultDuration }: { jobs: JobOption[]; defaultZone?: string; defaultDuration?: number }) {
  const [auth, setAuth] = useState<"loading" | "out" | "in">("loading");
  const [secured, setSecured] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api("GET", "/api/admin/availability");
    if (r.status === 401) return setAuth("out");
    if (!r.ok) return setLoadError(r.data.error ?? "Couldn't load availability.");
    setLoadError(null);
    setData(r.data as unknown as Data);
  }, []);

  useEffect(() => {
    api("GET", "/api/admin/session").then((r) => {
      const s = r.data as { secured?: boolean; signedIn?: boolean };
      setSecured(Boolean(s.secured));
      if (s.signedIn) {
        setAuth("in");
        void load();
      } else setAuth("out");
    });
  }, [load]);

  if (auth === "loading") return <p className="card mt-6 p-10 text-center text-sm text-ink/45">Loading…</p>;
  if (auth === "out") return <Login onDone={() => { setAuth("in"); void load(); }} />;

  const flash = (m: string) => {
    setNotice(m);
    setTimeout(() => setNotice(null), 4000);
  };

  return (
    <div className="mt-6">
      {notice && <div role="status" className="mb-4 rounded-lg bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">{notice}</div>}
      {form ? (
        <Editor
          key={form.id ?? "new"}
          initial={form}
          jobs={jobs}
          onCancel={() => setForm(null)}
          onSaved={async (m) => {
            setForm(null);
            flash(m);
            await load();
          }}
          onAuthLost={() => setAuth("out")}
        />
      ) : (
        <List
          data={data}
          loadError={loadError}
          onNew={() => setForm(blankForm(defaultZone, defaultDuration))}
          onEdit={(a) => setForm(toForm(a))}
          onChanged={async (m) => {
            if (m) flash(m);
            await load();
          }}
          secured={secured}
          onSignOut={async () => {
            await api("POST", "/api/admin/logout");
            setData(null);
            setAuth("out");
          }}
        />
      )}
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card mx-auto mt-10 max-w-sm space-y-4 p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        const r = await api("POST", "/api/admin/login", { password: pw });
        setBusy(false);
        if (r.ok) onDone();
        else setErr(r.data.error ?? "Sign-in failed.");
      }}
    >
      <h2 className="font-display text-lg font-bold">Recruiter sign-in</h2>
      <label className="block text-sm font-medium">
        Password
        <input type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} className={`${field} mt-1`} />
      </label>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <button disabled={busy || !pw} className={`${btn} w-full bg-ink text-white hover:bg-brand-600`}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}

function List({ data, loadError, secured, onNew, onEdit, onChanged, onSignOut }: {
  data: Data | null; secured: boolean; loadError: string | null; onNew: () => void; onEdit: (a: Availability) => void; onChanged: (m?: string) => Promise<void>; onSignOut: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [hDate, setHDate] = useState("");
  const [hReason, setHReason] = useState("");

  async function toggle(a: Availability) {
    setBusy(a.id);
    setError(null);
    const r = await api("PUT", `/api/admin/availability/${a.id}`, toBody({ ...toForm(a), active: !a.is_active }));
    setBusy(null);
    if (!r.ok) return setError(r.data.error ?? "Couldn't update.");
    await onChanged(a.is_active ? "Availability disabled. Candidates can no longer book it." : "Availability enabled.");
  }
  async function remove(a: Availability) {
    setBusy(a.id);
    setError(null);
    const r = await api("DELETE", `/api/admin/availability/${a.id}`);
    setBusy(null);
    if (!r.ok) return setError(r.data.error ?? "Couldn't delete.");
    await onChanged("Availability deleted.");
  }
  async function addHoliday() {
    setError(null);
    const r = await api("POST", "/api/admin/blocked-dates", { date: hDate, reason: hReason.trim() });
    if (!r.ok) return setError(r.data.error ?? "Couldn't block that date.");
    setHDate("");
    setHReason("");
    await onChanged("Date blocked for every role.");
  }
  async function removeHoliday(id: string) {
    const r = await api("DELETE", `/api/admin/blocked-dates/${id}`);
    if (!r.ok) return setError(r.data.error ?? "Couldn't remove.");
    await onChanged("Date unblocked.");
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button onClick={onNew} className={`${btn} bg-ink text-white hover:bg-brand-600`}>+ New availability</button>
        {secured && <button onClick={onSignOut} className="text-sm font-semibold text-ink/55 hover:text-ink">Sign out</button>}
      </div>
      {(error || loadError) && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700">{error ?? loadError}</p>}
      {!data && !loadError && <p className="card p-10 text-center text-sm text-ink/45">Loading availability…</p>}
      {data && data.availability.length === 0 && (
        <div className="card p-10 text-center text-sm text-ink/55">
          <p className="font-semibold text-ink">No availability yet.</p>
          <p className="mt-1">Candidates can&apos;t book until you add working hours for a role (or for all roles).</p>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {data?.availability.map((a) => (
          <article key={a.id} className={`card p-5 ${a.is_active ? "" : "opacity-70"}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold">{a.job_title ?? "All roles"}</h2>
                <p className="text-xs text-ink/50">{a.duration_minutes}-min interviews · {a.timezone}{a.buffer_minutes ? ` · ${a.buffer_minutes}-min buffer` : ""}{a.max_per_day ? ` · max ${a.max_per_day}/day` : ""}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${a.is_active ? "bg-emerald-100 text-emerald-800" : "bg-ink/10 text-ink/60"}`}>{a.is_active ? "Active" : "Disabled"}</span>
            </div>
            <ul className="mt-3 space-y-0.5 text-sm text-ink/70">
              {DAYS.map((d, i) => {
                const rs = a.rules.filter((r) => r.kind === "weekly" && r.weekday === i);
                return <li key={d} className="flex justify-between"><span>{d.slice(0, 3)}</span><span className={rs.length ? "" : "text-ink/35"}>{rs.length ? rs.map((r) => `${r.start}–${r.end}`).join(", ") : "Unavailable"}</span></li>;
              })}
            </ul>
            {(a.rules.some((r) => r.kind === "date") || a.blocked_dates.length > 0) && (
              <p className="mt-2 text-xs text-ink/50">{a.rules.filter((r) => r.kind === "date").length} custom date(s) · {a.blocked_dates.length} blocked</p>
            )}
            <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-paper p-3 text-center text-xs">
              <div><dt className="text-ink/45">Open slots</dt><dd className="text-base font-bold">{a.upcoming_slots}</dd></div>
              <div><dt className="text-ink/45">Booked</dt><dd className="text-base font-bold">{a.upcoming_bookings}</dd></div>
              <div><dt className="text-ink/45">Next slot</dt><dd className="text-xs font-semibold">{a.next_slot ? new Date(a.next_slot).toLocaleString("en-IN", { timeZone: a.timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"}</dd></div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={() => onEdit(a)} className={`${btn} border border-line hover:border-ink`}>Edit</button>
              <button onClick={() => toggle(a)} disabled={busy === a.id} className={`${btn} border border-line hover:border-ink`}>{a.is_active ? "Disable" : "Enable"}</button>
              <button onClick={() => remove(a)} disabled={busy === a.id} className={`${btn} text-red-600 hover:bg-red-50`}>Delete</button>
            </div>
          </article>
        ))}
      </div>

      {data && (
        <section className="card mt-8 p-5">
          <h2 className="font-display text-lg font-bold">Holidays for all roles</h2>
          <p className="text-sm text-ink/55">Blocked dates close every role&apos;s calendar for the whole day.</p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-xs font-medium">Date<input type="date" value={hDate} onChange={(e) => setHDate(e.target.value)} className={`${field} mt-1`} /></label>
            <label className="text-xs font-medium">Reason (optional)<input value={hReason} maxLength={160} onChange={(e) => setHReason(e.target.value)} className={`${field} mt-1`} /></label>
            <button onClick={addHoliday} disabled={!hDate} className={`${btn} bg-ink text-white hover:bg-brand-600`}>Block date</button>
          </div>
          <ul className="mt-3 divide-y divide-line text-sm">
            {data.global_blocked_dates.length === 0 && <li className="py-2 text-ink/45">No holidays blocked.</li>}
            {data.global_blocked_dates.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-2">
                <span>{fmtDate(b.date)}{b.reason && <span className="text-ink/50"> — {b.reason}</span>}</span>
                <button onClick={() => removeHoliday(b.id)} className="text-xs font-semibold text-red-600 hover:underline">Remove</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Editor({ initial, jobs, onCancel, onSaved, onAuthLost }: {
  initial: Form; jobs: JobOption[]; onCancel: () => void; onSaved: (m: string) => Promise<void>; onAuthLost: () => void;
}) {
  const [f, setF] = useState<Form>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [zoneList] = useState(zones);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const setDay = (i: number, ranges: Range[]) => setF((p) => ({ ...p, weekly: p.weekly.map((r, j) => (j === i ? ranges : r)) }));

  async function save() {
    setBusy(true);
    setErr(null);
    const body = toBody(f);
    const r = f.id ? await api("PUT", `/api/admin/availability/${f.id}`, body) : await api("POST", "/api/admin/availability", body);
    setBusy(false);
    if (r.status === 401) return onAuthLost();
    if (!r.ok) return setErr(r.data.error ?? "Couldn't save.");
    await onSaved(f.id ? "Availability updated." : "Availability created. Candidates can book it now.");
  }

  return (
    <form className="card space-y-8 p-6" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-bold">{f.id ? "Edit availability" : "New availability"}</h2>
        <button type="button" onClick={onCancel} className="text-sm font-semibold text-ink/55 hover:text-ink">Cancel</button>
      </div>

      <section className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">Job role
          <select value={f.jobId} onChange={(e) => set("jobId", e.target.value)} disabled={Boolean(f.id)} className={`${field} mt-1`}>
            <option value="">All roles</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
          </select>
          <span className="mt-1 block text-xs font-normal text-ink/45">A role&apos;s own availability overrides the &quot;All roles&quot; one.</span>
        </label>
        <label className="text-sm font-medium">Time zone
          <input list="tz-list" value={f.timezone} onChange={(e) => set("timezone", e.target.value)} className={`${field} mt-1`} />
          <datalist id="tz-list">{zoneList.map((z) => <option key={z} value={z} />)}</datalist>
          <span className="mt-1 block text-xs font-normal text-ink/45">The working hours below are in this zone. Candidates see times in theirs.</span>
        </label>
        <div className="text-sm font-medium">Interview duration
          <div className="mt-1 flex gap-2" role="radiogroup" aria-label="Interview duration">
            {DURATIONS.map((d) => (
              <button key={d} type="button" role="radio" aria-checked={f.duration === d} onClick={() => set("duration", d)}
                className={`${btn} border ${f.duration === d ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:border-ink"}`}>{d} min</button>
            ))}
          </div>
        </div>
        <label className="text-sm font-medium">Internal label (optional)
          <input value={f.title} maxLength={120} onChange={(e) => set("title", e.target.value)} className={`${field} mt-1`} />
        </label>
      </section>

      <section>
        <h3 className="font-semibold">Weekly working hours</h3>
        <div className="mt-2 divide-y divide-line rounded-lg border border-line">
          {DAYS.map((d, i) => {
            const ranges = f.weekly[i];
            return (
              <div key={d} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <label className="flex w-36 items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={ranges.length > 0} onChange={(e) => setDay(i, e.target.checked ? [{ start: "10:00", end: "17:00" }] : [])} />
                  {d}
                </label>
                {ranges.length === 0 ? <span className="text-sm text-ink/40">Unavailable</span> : (
                  <div className="flex flex-col gap-2">
                    {ranges.map((r, k) => (
                      <div key={k} className="flex items-center gap-2">
                        <input type="time" aria-label={`${d} start`} value={r.start} onChange={(e) => setDay(i, ranges.map((x, j) => (j === k ? { ...x, start: e.target.value } : x)))} className={`${field} w-32`} />
                        <span className="text-ink/40">to</span>
                        <input type="time" aria-label={`${d} end`} value={r.end} onChange={(e) => setDay(i, ranges.map((x, j) => (j === k ? { ...x, end: e.target.value } : x)))} className={`${field} w-32`} />
                        {ranges.length > 1 && <button type="button" aria-label="Remove range" onClick={() => setDay(i, ranges.filter((_, j) => j !== k))} className="text-ink/40 hover:text-red-600">✕</button>}
                        {k === ranges.length - 1 && <button type="button" onClick={() => setDay(i, [...ranges, { start: "14:00", end: "17:00" }])} className="text-xs font-semibold text-brand-600">+ add range</button>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium">Slot interval
          <select value={f.interval} onChange={(e) => set("interval", e.target.value)} className={`${field} mt-1`}>
            <option value="">Same as duration ({f.duration} min)</option>
            {[15, 30, 45, 60].map((n) => <option key={n} value={n}>Every {n} min</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Buffer between interviews
          <select value={f.buffer} onChange={(e) => set("buffer", Number(e.target.value))} className={`${field} mt-1`}>
            {[0, 5, 10, 15, 30].map((n) => <option key={n} value={n}>{n === 0 ? "No buffer" : `${n} min`}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Max interviews per day
          <input type="number" min={1} max={100} placeholder="No limit" value={f.maxPerDay} onChange={(e) => set("maxPerDay", e.target.value)} className={`${field} mt-1`} />
        </label>
        <label className="text-sm font-medium">Minimum notice
          <select value={f.noticeHours} onChange={(e) => set("noticeHours", Number(e.target.value))} className={`${field} mt-1`}>
            {[0, 1, 2, 4, 12, 24, 48].map((n) => <option key={n} value={n}>{n === 0 ? "None" : `${n} hour${n > 1 ? "s" : ""}`}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Candidates can book up to
          <select value={f.windowDays} onChange={(e) => set("windowDays", Number(e.target.value))} className={`${field} mt-1`}>
            {[7, 14, 30, 60, 90].map((n) => <option key={n} value={n}>{n} days ahead</option>)}
          </select>
        </label>
      </section>

      <section>
        <h3 className="font-semibold">Custom available dates</h3>
        <p className="text-xs text-ink/50">Hours for one specific date. They replace the weekly hours on that date, and also open days that are normally unavailable.</p>
        <div className="mt-2 space-y-2">
          {f.custom.map((c, k) => (
            <div key={k} className="flex flex-wrap items-center gap-2">
              <input type="date" aria-label="Custom date" value={c.date} onChange={(e) => set("custom", f.custom.map((x, j) => (j === k ? { ...x, date: e.target.value } : x)))} className={`${field} w-44`} />
              <input type="time" aria-label="Custom start" value={c.start} onChange={(e) => set("custom", f.custom.map((x, j) => (j === k ? { ...x, start: e.target.value } : x)))} className={`${field} w-32`} />
              <span className="text-ink/40">to</span>
              <input type="time" aria-label="Custom end" value={c.end} onChange={(e) => set("custom", f.custom.map((x, j) => (j === k ? { ...x, end: e.target.value } : x)))} className={`${field} w-32`} />
              <button type="button" aria-label="Remove custom date" onClick={() => set("custom", f.custom.filter((_, j) => j !== k))} className="text-ink/40 hover:text-red-600">✕</button>
            </div>
          ))}
          <button type="button" onClick={() => set("custom", [...f.custom, { date: "", start: "10:00", end: "14:00" }])} className="text-sm font-semibold text-brand-600">+ Add custom date</button>
        </div>
      </section>

      <section>
        <h3 className="font-semibold">Blocked dates (holidays, leave)</h3>
        <p className="text-xs text-ink/50">Candidates can&apos;t book these dates for this role.</p>
        <div className="mt-2 space-y-2">
          {f.blocked.map((b, k) => (
            <div key={k} className="flex flex-wrap items-center gap-2">
              <input type="date" aria-label="Blocked date" value={b.date} onChange={(e) => set("blocked", f.blocked.map((x, j) => (j === k ? { ...x, date: e.target.value } : x)))} className={`${field} w-44`} />
              <input placeholder="Reason (optional)" aria-label="Reason" maxLength={160} value={b.reason} onChange={(e) => set("blocked", f.blocked.map((x, j) => (j === k ? { ...x, reason: e.target.value } : x)))} className={`${field} w-64`} />
              <button type="button" aria-label="Remove blocked date" onClick={() => set("blocked", f.blocked.filter((_, j) => j !== k))} className="text-ink/40 hover:text-red-600">✕</button>
            </div>
          ))}
          <button type="button" onClick={() => set("blocked", [...f.blocked, { date: "", reason: "" }])} className="text-sm font-semibold text-brand-600">+ Block a date</button>
        </div>
      </section>

      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={f.active} onChange={(e) => set("active", e.target.checked)} /> Active (candidates can book)
      </label>

      {err && <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700">{err}</p>}
      <div className="flex gap-3">
        <button disabled={busy} className={`${btn} bg-ink text-white hover:bg-brand-600`}>{busy ? "Saving…" : f.id ? "Save changes" : "Create availability"}</button>
        <button type="button" onClick={onCancel} className={`${btn} border border-line hover:border-ink`}>Cancel</button>
      </div>
    </form>
  );
}
