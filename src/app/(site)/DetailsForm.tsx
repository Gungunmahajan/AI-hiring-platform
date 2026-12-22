"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { readResume, submitApplication, type ReadResult } from "./actions";

export type Role = {
  id?: string;
  company?: string;
  title: string;
  category: string;
  mode: string;
  type: string;
  exp: string;
  summary: string;
  responsibilities: string[];
  requirements?: string[];
  benefits?: string[];
  hrPhone?: string;
  aboutCompany?: string;
  website?: string;
  location?: string;
  openings?: number;
  skills: string[];
  niceToHave: string[];
  techMin: number;
  hrMin: number;
};

const RESUME_OK = /\.(pdf|docx|txt)$/i;
const RESUME_MAX = 5 * 1024 * 1024;

const field =
  "mt-1 w-full rounded-xl border border-ink/10 bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition placeholder:text-ink/35 hover:border-ink/20 focus:border-brand-500 focus:ring-4 focus:ring-brand-100";
const svg = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

// Fixed category order for the tabs, and one icon + colour per category.
const CATEGORIES = ["Tech", "Management", "Intern", "Engineering", "Finance", "Analyst", "Healthcare"];
const KINDS: { test: RegExp; icon: string; tint: string }[] = [
  { test: /^tech/i, icon: "M16 18l6-6-6-6M8 6l-6 6 6 6", tint: "from-brand-600 to-indigo-400" },
  { test: /^manage/i, icon: "M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2zM16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16", tint: "from-amber-500 to-orange-400" },
  { test: /^intern/i, icon: "M22 10L12 5 2 10l10 5 10-5zM6 12v5c3 2 9 2 12 0v-5", tint: "from-emerald-500 to-teal-400" },
  { test: /^engineer/i, icon: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-2.9 1.2V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-2.9-1.2l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00-1.2-2.9H3a2 2 0 110-4h.1a1.7 1.7 0 001.2-2.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 002.9-1.2V3a2 2 0 114 0v.1a1.7 1.7 0 002.9 1.2l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 001.2 2.9H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z", tint: "from-slate-600 to-slate-400" },
  { test: /^financ/i, icon: "M6 3h12M6 8h12M6 13l8.5 8M6 13h3a5 5 0 000-10", tint: "from-green-600 to-lime-500" },
  { test: /^analyst/i, icon: "M3 3v18h18M7 15l4-4 3 3 5-6", tint: "from-sky-500 to-cyan-400" },
  { test: /^health/i, icon: "M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 000-7.8z", tint: "from-rose-500 to-pink-400" },
  { test: /.*/, icon: "M12 2l2.1 6.1 6.1 2.1-6.1 2.1L12 19l-2.1-6.6-6.1-2.1 6.1-2.1z", tint: "from-violet-600 to-fuchsia-500" },
];
const PAGE = 18;
const kindOf = (r: Role) => KINDS.find((k) => k.test.test(r.category))!;

function RoleIcon({ role, size = 44 }: { role: Role; size?: number }) {
  const k = kindOf(role);
  return (
    <span className={`grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${k.tint} text-white shadow-md`} style={{ width: size, height: size }}>
      <svg width={size * 0.45} height={size * 0.45} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={k.icon} /></svg>
    </span>
  );
}

// Home page: role list on the left, a sticky "Your application" panel on the right. Pick a role → its rounds and the
// resume upload show in the panel → submit → success page with the match score.
export function RolePicker({ roles: given }: { roles: Role[] }) {
  // Service lists newest first: show oldest first, grouped in the fixed category order.
  const roles = useMemo(() => {
    const rank = (c: string) => (CATEGORIES.indexOf(c) === -1 ? 99 : CATEGORIES.indexOf(c));
    return [...given].reverse().sort((x, y) => rank(x.category) - rank(y.category));
  }, [given]);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("All");
  const [role, setRole] = useState<Role | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const counts = useMemo(() => {
    const m = new Map<string, number>([["All", roles.length]]);
    roles.forEach((r) => m.set(r.category, (m.get(r.category) ?? 0) + 1));
    const rank = (c: string) => (c === "All" ? -1 : CATEGORIES.indexOf(c) === -1 ? 99 : CATEGORIES.indexOf(c));
    return [...m.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
  }, [roles]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return roles.filter((r) => (cat === "All" || r.category === cat) && (!q || `${r.title} ${r.category} ${r.skills.join(" ")}`.toLowerCase().includes(q)));
  }, [roles, query, cat]);

  const choose = (r: Role) => setRole(r);

  return (
    <div className="mx-auto mt-12 max-w-5xl">
      <section className="rise min-w-0" style={{ animationDelay: "240ms" }}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-2xl font-bold">Open roles <span className="ml-1 align-middle text-sm font-semibold text-ink/40">{shown.length}</span></h2>
          <label className="relative block sm:w-72">
            <svg className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/35" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} placeholder="Search roles" aria-label="Search roles" className="w-full rounded-xl border border-white bg-white/90 py-2.5 pl-10 pr-3 text-sm shadow-sm outline-none transition focus:ring-4 focus:ring-brand-100" />
          </label>
        </div>

        <div className="no-scrollbar mt-4 flex gap-1 overflow-x-auto border-b border-ink/10 pb-px">
          {counts.map(([c, n]) => (
            <button
              type="button"
              key={c}
              onClick={() => { setCat(c); setLimit(PAGE); }}
              className={`relative shrink-0 px-3.5 py-2.5 text-sm font-semibold transition ${cat === c ? "text-brand-700" : "text-ink/50 hover:text-ink"}`}
            >
              {c} <span className="text-xs font-medium opacity-60">{n}</span>
              <span className={`absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-600 transition ${cat === c ? "scale-x-100" : "scale-x-0"}`} />
            </button>
          ))}
        </div>

        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.slice(0, limit).map((r, i) => {
            const on = role?.title === r.title;
            return (
              <li key={r.title} className="rise" style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
                <button
                  type="button"
                  onClick={() => choose(r)}
                  aria-pressed={on}
                  className={`group flex h-full w-full items-center gap-3 rounded-2xl border p-3 text-left transition duration-300 ${
                    on ? "border-brand-400 bg-white shadow-lg shadow-brand-500/15 ring-4 ring-brand-100" : "border-white bg-white/80 hover:-translate-y-0.5 hover:bg-white hover:shadow-md"
                  }`}
                >
                  <RoleIcon role={r} size={40} />
                  <span className="min-w-0 flex-1 text-sm font-bold leading-snug">{r.title}</span>
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full transition ${on ? "bg-brand-600 text-white" : "text-brand-400 group-hover:bg-brand-50 group-hover:text-brand-600"}`}>
                    {on ? (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    ) : (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
          {shown.length === 0 && (
            <li className="rounded-2xl bg-white/70 p-8 text-center text-sm text-ink/55 sm:col-span-2 lg:col-span-3">{roles.length ? "No roles match your search." : "No open roles right now. Please check back soon."}</li>
          )}
        </ul>
        {shown.length > limit && (
          <div className="mt-6 text-center">
            <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="rounded-full border border-brand-200 bg-white px-6 py-2.5 text-sm font-semibold text-brand-700 shadow-sm transition hover:bg-brand-50">
              Load more roles
            </button>
          </div>
        )}
      </section>

      {role && <ResumeModal key={role.title} role={role} onClose={() => setRole(null)} />}
    </div>
  );
}

// Popup after choosing a role: just the resume upload (details read from it) and submit. The JD stays HR input and
// is used only when the resume is screened.
function ResumeModal({ role, onClose }: { role: Role; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [busy, onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6" role="dialog" aria-modal="true" aria-label={`Apply for ${role.title}`}>
      <button type="button" aria-label="Close" onClick={() => !busy && onClose()} className="animate-fade-in absolute inset-0 bg-ink/40 backdrop-blur-sm" />
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto">
        <Application role={role} onClose={onClose} onBusy={setBusy} />
      </div>
    </div>
  );
}

// Resume upload form for the chosen role (inside the popup).
function Application({ role, onClose, onBusy }: { role: Role; onClose: () => void; onBusy: (b: boolean) => void }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [drag, setDrag] = useState(false);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<Extract<ReadResult, { ok: true }> | null>(null);

  async function pickFile(f: File | null | undefined) {
    setError(null);
    if (!f) return;
    if (!RESUME_OK.test(f.name)) return setError("Please choose a PDF, DOCX or TXT file.");
    if (f.size > RESUME_MAX) return setError("This file is larger than 5 MB.");
    if (fileRef.current) {
      const dt = new DataTransfer();
      dt.items.add(f);
      fileRef.current.files = dt.files;
    }
    setFileName(f.name);
    setDetails(null);
    setReading(true);
    const fd = new FormData();
    fd.append("resume", f);
    try {
      const r = await readResume(fd);
      if (!r.ok) {
        setError(r.error);
        clearFile();
      } else setDetails(r);
    } catch {
      setError("Couldn't read the resume. Please try again.");
      clearFile();
    }
    setReading(false);
  }

  function clearFile() {
    if (fileRef.current) fileRef.current.value = "";
    setFileName("");
    setDetails(null);
  }

  async function submit(form: HTMLFormElement) {
    setError(null);
    setBusy(true);
    onBusy(true);
    try {
      const r = await submitApplication(new FormData(form));
      if (!r.ok) {
        setError(r.error);
        setBusy(false);
        onBusy(false);
        return;
      }
      router.push(`/applications/${r.ref}`);
      // the home page stays mounted behind the next one: close the popup so Back returns to a clean role list
      setTimeout(() => { onBusy(false); onClose(); }, 1200);
    } catch {
      setError("Couldn't submit. Please try again.");
      setBusy(false);
      onBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (!busy && details) void submit(e.currentTarget); }}
      className="animate-fade-in overflow-hidden rounded-[1.75rem] bg-white shadow-2xl"
    >
      <input type="hidden" name="position" value={role.title} />
      <div className="flex items-center gap-3 border-b border-ink/5 p-5">
        <RoleIcon role={role} size={48} />
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-brand-500">Your application</p>
          <h3 className="truncate text-lg font-bold leading-tight">{role.title}</h3>
          <p className="truncate text-xs text-ink/50">{role.category}</p>
        </div>
        <button type="button" onClick={() => !busy && onClose()} aria-label="Close" className="ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink/50 transition hover:bg-ink/5 hover:text-ink">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>

      <div className="space-y-5 p-5">

        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void pickFile(e.dataTransfer.files?.[0]); }}
          className={`relative flex items-center gap-3 rounded-2xl border-2 border-dashed p-4 transition ${
            drag ? "border-brand-500 bg-brand-50" : fileName ? "border-emerald-300 bg-emerald-50/50" : "border-brand-200 bg-brand-50/30 hover:border-brand-400"
          }`}
        >
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white shadow-sm ${fileName ? "text-emerald-600" : "text-brand-600"}`}>
            {reading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" /> : fileName ? <svg {...svg}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : <svg {...svg}><path d="M12 16V4m0 0l-4 4m4-4l4 4M4 20h16" /></svg>}
          </span>
          <span className="min-w-0 flex-1">
            {fileName ? (
              <>
                <span className="block truncate text-sm font-semibold">{fileName}</span>
                <span className="block text-xs text-ink/55">{reading ? "Reading your resume…" : "Details filled from your resume"}</span>
              </>
            ) : (
              <>
                <span className="block text-sm font-semibold">Upload your resume</span>
                <span className="block text-xs text-ink/50">PDF, DOCX or TXT · up to 5 MB</span>
              </>
            )}
          </span>
          <input ref={fileRef} type="file" name="resume" accept=".pdf,.docx,.txt" aria-label="Upload resume" className={`absolute inset-0 cursor-pointer opacity-0 ${fileName ? "pointer-events-none" : ""}`} onChange={(e) => void pickFile(e.target.files?.[0])} />
          {fileName && !reading && <button type="button" onClick={clearFile} className="relative z-10 shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold text-ink/55 hover:bg-ink/5">Change</button>}
        </div>

        {details && (
          <div key={fileName} className="rise space-y-3">
            <label className="block text-xs font-semibold text-ink/70">Full name
              <input required name="name" autoComplete="name" minLength={2} maxLength={80} defaultValue={details.name} className={field} placeholder="Your full name" />
            </label>
            <label className="block text-xs font-semibold text-ink/70">Email
              <input required type="email" name="email" autoComplete="email" maxLength={120} defaultValue={details.email} className={field} placeholder="you@example.com" />
            </label>
            <label className="block text-xs font-semibold text-ink/70">Phone
              <input required type="tel" name="phone" autoComplete="tel" maxLength={32} defaultValue={details.phone} className={field} placeholder="+91 98765 43210" />
            </label>
          </div>
        )}

        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}

        <button
          type="submit"
          disabled={busy || reading || !details}
          className="btn-sheen flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-fuchsia-500 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-brand-600/30 transition hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-50 disabled:shadow-none"
        >
          {busy ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> Matching your resume…</> : <>Submit &amp; see my score →</>}
        </button>
      </div>
    </form>
  );
}

