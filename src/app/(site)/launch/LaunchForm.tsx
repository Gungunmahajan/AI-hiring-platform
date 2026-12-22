"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { readResume, submitApplication, type ReadResult } from "../actions";
import type { Role } from "../DetailsForm";

const OK = /\.(pdf|docx|txt)$/i;
const MAX = 5 * 1024 * 1024;
const CHIPS = 12;
const ORDER = ["Tech", "Management", "Intern", "Engineering", "Finance", "Analyst", "Healthcare"];
const rank = (c: string) => (ORDER.indexOf(c) === -1 ? 99 : ORDER.indexOf(c));

const label = "text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500";
const jdTitle = "flex items-center gap-2.5 text-[15px] font-extrabold text-slate-900";
const jdDot = "h-5 w-1.5 rounded-full bg-gradient-to-b from-brand-500 to-fuchsia-500";
const box = "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-100";
const ico = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function LaunchForm({ roles, initialId }: { roles: Role[]; initialId?: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const jdRef = useRef<HTMLElement>(null);
  const resumeRef = useRef<HTMLElement>(null);
  // The page moves down step by step by itself, at its own calm pace (not the visitor's scroll speed). Any scroll, touch,
  // click or key press by the visitor cancels the move in progress and the pending next step.
  const raf = useRef(0);
  const auto = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const glide = (el: HTMLElement | null, ms = 1400) => {
    if (!el) return;
    cancelAnimationFrame(raf.current);
    const from = window.scrollY;
    const to = el.getBoundingClientRect().top + from - 84;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return window.scrollTo(0, to);
    const t0 = performance.now();
    const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      window.scrollTo(0, from + (to - from) * ease(p));
      if (p < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const goTo = (el: HTMLElement | null) => { clearTimeout(auto.current); auto.current = setTimeout(() => glide(el), 250); };
  useEffect(() => {
    const cancel = () => { cancelAnimationFrame(raf.current); clearTimeout(auto.current); };
    const evs = ["wheel", "touchstart", "keydown"] as const;
    evs.forEach((e) => window.addEventListener(e, cancel, { passive: true }));
    return () => { evs.forEach((e) => window.removeEventListener(e, cancel)); cancel(); };
  }, []);
  // after a listed role is picked: glide to its job description, then (after a moment to read) on to the resume step
  const afterRole = () => {
    clearTimeout(auto.current);
    auto.current = setTimeout(() => {
      glide(jdRef.current);
    }, 250);
  };
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("All");
  const [all, setAll] = useState(false);
  const initial = initialId ? roles.find((r) => r.id === initialId) ?? null : null;
  const [role, setRole] = useState<Role | null>(initial);
  // Opened from a job card ("Apply now"): the role is fixed. Step 1 shows its title and JD, step 2 is the resume upload.
  const [locked, setLocked] = useState(!!initial);
  const [step] = useState<1 | 2>(2); // job details and the resume upload are shown together on one page
  const [custom, setCustom] = useState(false);
  const [cTitle, setCTitle] = useState("");
  const [cJd, setCJd] = useState("");
  const [fileName, setFileName] = useState("");
  const [drag, setDrag] = useState(false);
  const [reading, setReading] = useState(false);
  const [details, setDetails] = useState<Extract<ReadResult, { ok: true }> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const cats = useMemo(() => {
    const m = new Map<string, number>();
    roles.forEach((r) => m.set(r.category, (m.get(r.category) ?? 0) + 1));
    return [["All", roles.length] as [string, number], ...[...m.entries()].sort((a, b) => rank(a[0]) - rank(b[0]))];
  }, [roles]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return roles.filter((r) => (cat === "All" || r.category === cat) && (!q || `${r.title} ${r.category}`.toLowerCase().includes(q))).sort((x, y) => rank(x.category) - rank(y.category));
  }, [roles, query, cat]);
  const chips = all || query || cat !== "All" ? shown : shown.slice(0, CHIPS);

  async function pick(f?: File | null) {
    setError("");
    if (!f) return;
    if (!OK.test(f.name)) return setError("Please choose a PDF, DOCX or TXT file.");
    if (f.size > MAX) return setError("This file is larger than 5 MB.");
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
      if (r.ok) { setDetails(r); goTo(resumeRef.current); }
      else {
        setError(r.error);
        clear();
      }
    } catch {
      setError("Couldn't read the resume. Please try again.");
      clear();
    }
    setReading(false);
  }
  function clear() {
    if (fileRef.current) fileRef.current.value = "";
    setFileName("");
    setDetails(null);
  }
  // coming back (browser Back) to this page after a submit must not leave the button stuck on "Submitting…"
  // (Next keeps the previous page's state when you go Back, and re-runs this effect when the page is shown again.)
  useEffect(() => {
    const unstick = () => setBusy(false);
    const t = setTimeout(unstick, 0);
    window.addEventListener("pageshow", unstick);
    window.addEventListener("popstate", unstick);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pageshow", unstick);
      window.removeEventListener("popstate", unstick);
    };
  }, []);

  async function submit(form: HTMLFormElement) {
    setError("");
    setBusy(true);
    try {
      const r = await submitApplication(new FormData(form));
      if (!r.ok) {
        setError(r.error);
        setBusy(false);
        return;
      }
      router.push(`/applications/${r.ref}`);
    } catch {
      setError("Couldn't submit. Please try again.");
      setBusy(false);
    }
  }

  // a role is "active" once a listed role is chosen, or a custom title + job description is filled in
  const active = custom ? cTitle.trim().length >= 2 && cJd.trim().length >= 20 : !!role;
  const ready = active && !!details && !reading;
  // Opened from a job card. Top: the job at a glance. Below: the job in section cards (left) and the application panel (right).
  // The resume is all the applicant gives; name / email / phone are read from it (only a field it did not have is asked for).
  if (locked && role) {
    const facts: [string, string][] = ([["Experience", role.exp], ["Job type", role.type], ["Work mode", role.mode], ["Location", role.location ?? ""], ["Openings", role.openings ? String(role.openings) : ""]] as [string, string][]).filter(([, v]) => v);
    const sec = "mb-2.5 text-base font-bold text-slate-900";
    const bullets = (items: string[]) => (
      <ul className="list-disc space-y-2 pl-5 text-[15px] leading-7 text-slate-700 marker:text-slate-400">
        {items.map((x, i) => <li key={`${i}-${x}`}>{x.replace(/^\s*\d+[.)]\s*/, "")}</li>)}
      </ul>
    );
    const list = (items: string[]) => (
      <ol className="space-y-3.5 text-[15px] leading-7 text-slate-700">
        {items.map((x, i) => (
          <li key={`${i}-${x}`} className="flex gap-3.5">
            <span aria-hidden className="mt-[0.2rem] grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
            <span>{x.replace(/^\s*\d+[.)]\s*/, "")}</span>
          </li>
        ))}
      </ol>
    );
    return (
      <form onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void submit(e.currentTarget); }} className="mt-5">
        <input type="hidden" name="position" value={role.title} />

        {/* the job at a glance, laid out like a job-portal listing: title and company, icon facts, openings and an Apply button */}
        <header className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <button type="button" onClick={() => { setLocked(false); setRole(null); }} className="mb-1 text-xs font-medium text-slate-500 hover:text-brand-700">← Other roles</button>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{role.title}</h1>
              <p className="mt-0.5 text-sm font-medium text-slate-600">{[role.company || "Open role", role.category].filter(Boolean).join(" · ")}</p>
            </div>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-brand-600 to-fuchsia-500 text-lg font-extrabold text-white shadow-md shadow-brand-600/20">{(role.company || role.title).charAt(0).toUpperCase()}</span>
          </div>
          <ul className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-sm text-slate-700">
            {([
              [role.exp, "M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2zM16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2"],
              [role.type, "M12 8v4l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z"],
              [role.mode, "M4 5h16v11H4zM8 20h8M12 16v4"],
              [role.location ?? "", "M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z"],
              [role.openings ? `${role.openings} opening${role.openings === 1 ? "" : "s"}` : "", "M17 20v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M10 10a4 4 0 100-8 4 4 0 000 8zM21 20v-2a4 4 0 00-3-3.9M16 2.1a4 4 0 010 7.8"],
            ] as [string, string][]).filter(([v]) => v).map(([v, d]) => (
              <li key={d} className="flex items-center gap-1.5"><svg {...ico} width={16} height={16} className="text-slate-400"><path d={d} /></svg>{v}</li>
            ))}
          </ul>
        </header>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* the job: one card, sections inside it */}
          <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <h2 className="text-xl font-bold text-slate-900">Job description</h2>
            {role.summary && <section><h3 className={sec}>About the role</h3><p className="text-[15px] leading-7 text-slate-700">{role.summary}</p></section>}
            {role.responsibilities.length > 0 && <section><h3 className={sec}>Roles &amp; responsibilities</h3>{bullets(role.responsibilities)}</section>}
            {!!role.requirements?.length && <section><h3 className={sec}>Requirements</h3>{bullets(role.requirements)}</section>}
            {!!role.benefits?.length && <section><h3 className={sec}>Perks and benefits</h3>{bullets(role.benefits)}</section>}
            {role.skills.length > 0 && <section><h3 className={sec}>Key skills</h3><div className="flex flex-wrap gap-2">{role.skills.map((k) => <span key={k} className="rounded-full border border-slate-300 px-3.5 py-1 text-[13px] font-medium text-slate-700">{k}</span>)}</div></section>}
            {(role.aboutCompany || role.hrPhone || role.website) ? <CompanyInfo company={role.company} about={role.aboutCompany} phone={role.hrPhone} website={role.website} sec={sec} /> : null}
          </div>

          {/* the application */}
          <aside ref={resumeRef} className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:[scrollbar-width:thin]">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-md shadow-brand-900/5">
              <h2 className="text-lg font-bold text-slate-900">Apply for this role</h2>
              <p className="mt-1 text-sm text-slate-500">Upload your resume. That is all we need: your details are read from it.</p>

              <div
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); void pick(e.dataTransfer.files?.[0]); }}
                className={`relative mt-5 rounded-xl border-2 border-dashed px-4 py-7 text-center transition ${drag ? "border-brand-500 bg-brand-50" : fileName ? "border-emerald-300 bg-emerald-50/40" : "border-slate-300 hover:border-brand-500 hover:bg-brand-50/40"}`}
              >
                {reading ? (
                  <div className="flex flex-col items-center gap-2"><span className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-brand-600" /><p className="text-sm font-medium text-slate-700">Reading your resume…</p></div>
                ) : fileName ? (
                  <div className="flex items-center gap-3 text-left">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white text-emerald-600 ring-1 ring-emerald-200"><svg {...ico}><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z" /><path d="M14 3v5h5M9 13l2 2 4-4" /></svg></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{fileName}</span><span className="block text-xs text-emerald-700">Resume uploaded</span></span>
                    <button type="button" onClick={clear} className="relative z-10 shrink-0 text-xs font-semibold text-brand-700 hover:underline">Replace</button>
                  </div>
                ) : (
                  <>
                    <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-brand-50 text-brand-600"><svg {...ico}><path d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" /></svg></span>
                    <p className="mt-3 text-sm font-semibold text-slate-900">Upload your resume</p>
                    <p className="mt-0.5 text-xs text-slate-500">Drag and drop, or click to browse. PDF, DOCX or TXT, up to 5 MB.</p>
                  </>
                )}
                <input ref={fileRef} type="file" name="resume" accept=".pdf,.docx,.txt" aria-label="Upload resume" className={`absolute inset-0 cursor-pointer opacity-0 ${fileName ? "pointer-events-none" : ""}`} onChange={(e) => void pick(e.target.files?.[0])} />
              </div>

              {details && !reading && (
                <div key={fileName} className="rise mt-5 grid gap-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Your details <span className="ml-1 normal-case tracking-normal text-emerald-600">· read from your resume, edit if needed</span></p>
                  {([["name", "Full name", "text", 80], ["email", "Email", "email", 120], ["phone", "Phone number", "tel", 32]] as const).map(([k, title, type, max]) => (
                    <label key={k} className="block text-xs font-semibold text-slate-600">{title}
                      <input required name={k} type={type} maxLength={max} minLength={k === "name" ? 2 : undefined} defaultValue={String(details[k] ?? "")} className={box} />
                    </label>
                  ))}
                </div>
              )}

              {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}
              <button type="submit" disabled={!ready || busy} className="btn-sheen mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-3.5 text-sm font-bold text-white shadow-md shadow-brand-600/25 transition hover:bg-brand-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none">
                {busy ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> Submitting…</> : "Submit application"}
              </button>
            </div>

            <p className="px-2 text-center text-xs text-slate-400">Your resume is only used to match you with this role.</p>
          </aside>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void submit(e.currentTarget); }} className={`mt-4 ${locked ? "pb-24" : ""}`}>
      <input type="hidden" name="position" value={custom ? "" : role?.title ?? ""} />
      {custom && <><input type="hidden" name="job_title" value={cTitle.trim()} /><input type="hidden" name="job_description" value={cJd.trim()} /></>}

      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-brand-900/5">
        {/* 1 · role */}
        <section className={`p-5 sm:p-7 ${locked ? "hidden" : ""}`}>
          <div className="flex items-center justify-between gap-3">
            <p className={label}>1 · Role</p>
            <span className="text-xs text-slate-400">{shown.length} of {roles.length} roles</span>
          </div>
          <div className="flex items-start gap-2.5">
            <div className="relative min-w-0 flex-1">
              <svg {...ico} className="pointer-events-none absolute left-3.5 top-[1.15rem] text-slate-400"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input value={query} onChange={(e) => { setQuery(e.target.value); setAll(false); }} placeholder="Search a role, e.g. designer, data, sales" className={`${box} pl-10`} />
            </div>
            <button
              type="button"
              aria-pressed={custom}
              onClick={() => { setCustom(true); setRole(null); goTo(jdRef.current); }}
              className={`mt-1.5 inline-flex h-[42px] shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold transition ${custom ? "border-brand-500 bg-brand-600 text-white shadow-md shadow-brand-600/25" : "border-dashed border-brand-300 bg-brand-50/60 text-brand-700 hover:border-brand-500 hover:bg-brand-50"}`}
            >
              <svg {...ico} width={15} height={15}><path d="M12 5v14M5 12h14" /></svg><span className="hidden sm:inline">Custom job description</span><span className="sm:hidden">Custom</span>
            </button>
          </div>
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {cats.map(([c, n]) => (
              <button key={c} type="button" onClick={() => { setCat(c); setAll(false); }} className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${cat === c ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                {c} <span className={cat === c ? "text-white/60" : "text-slate-400"}>{n}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Select a role">
            {chips.map((r) => (
              <button
                key={r.id ?? r.title}
                type="button"
                role="radio"
                aria-checked={role === r}
                onClick={() => { setRole(r); setCustom(false); afterRole(); }}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${role === r ? "border-brand-500 bg-brand-600 text-white shadow-md shadow-brand-600/25" : "border-slate-200 bg-white text-slate-700 hover:border-brand-400 hover:text-brand-600"}`}
              >
                {r.title}
              </button>
            ))}
            {!query && !all && cat === "All" && shown.length > CHIPS && (
              <button type="button" onClick={() => setAll(true)} className="rounded-full border border-dashed border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-500 hover:border-brand-400 hover:text-brand-600">+ {shown.length - CHIPS} more</button>
            )}
            {shown.length === 0 && <p className="text-sm text-slate-500">No role matches &ldquo;{query}&rdquo;.</p>}
          </div>
        </section>

        {/* 2 · job description */}
        <section ref={jdRef} className="scroll-mt-20 border-t border-slate-100 bg-slate-50/50 p-5 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            {locked && role ? (
              <nav aria-label="Breadcrumb" className="text-sm text-slate-500"><Link href="/" className="hover:text-brand-700">Home</Link> » <Link href="/" className="hover:text-brand-700">Jobs</Link> » <span className="font-semibold text-slate-700">{role.title}</span></nav>
            ) : (
              <p className={label}>2 · Job description</p>
            )}
            {locked && <button type="button" onClick={() => { setLocked(false); setRole(null); }} className="text-xs font-semibold text-slate-500 hover:text-brand-600">Choose a different role</button>}
          </div>
          {custom ? (
            <div className="rise mt-3 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-900">Your own job description</h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">0–3 yrs exp</span>
              </div>
              <label className="mt-4 block text-xs font-semibold text-slate-600">Role title
                <input value={cTitle} onChange={(e) => setCTitle(e.target.value)} maxLength={120} placeholder="e.g. Customer Success Associate" className={box} />
              </label>
              <label className="mt-3 block text-xs font-semibold text-slate-600">Job description
                <textarea value={cJd} onChange={(e) => setCJd(e.target.value)} maxLength={5000} rows={7} placeholder="Paste or write the responsibilities and the skills needed for the role (at least a couple of lines)." className={`${box} resize-y leading-relaxed`} />
              </label>
              <p className="mt-2 text-xs text-slate-400">We read the skills from this description and match your resume against it.</p>
            </div>
          ) : !role ? (
            <div className="mt-3 grid place-items-center rounded-2xl border border-dashed border-slate-300 bg-white/60 px-4 py-10 text-center">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-600"><svg {...ico}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg></span>
              <p className="mt-3 text-sm font-semibold text-slate-700">Select a role above</p>
              <p className="text-xs text-slate-500">Its job description appears here, or add your own with &ldquo;Custom job description&rdquo;.</p>
            </div>
          ) : (
            <article key={role.id ?? role.title} className="rise mt-3 overflow-hidden rounded-3xl border border-brand-100 bg-white shadow-[0_24px_60px_-30px_rgba(79,70,229,0.35)]">
              {/* header */}
              <header className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-500 to-fuchsia-500 px-6 py-7 text-white sm:px-8">
                <span aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-white/10" />
                <span aria-hidden className="pointer-events-none absolute -bottom-16 right-24 h-36 w-36 rounded-full bg-white/10" />
                {role.company && <p className="relative text-xs font-bold uppercase tracking-[0.18em] text-white/75">{role.company}</p>}
                <h1 className="relative mt-1 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">{role.title}</h1>
                <div className="relative mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                  {[role.category, role.location].filter((t): t is string => Boolean(t)).map((t) => <span key={t} className="rounded-full bg-white/20 px-3 py-1 backdrop-blur-sm">{t}</span>)}
                </div>
              </header>

              <div className="space-y-7 p-6 sm:p-8">
                {/* quick facts */}
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {([["Experience", `${role.exp}`], ["Job type", role.type], ["Work mode", role.mode], ["Openings", role.openings ? String(role.openings) : ""]] as [string, string][]).filter(([, v]) => v).map(([k, v]) => (
                    <div key={k} className="rounded-2xl bg-brand-50/60 px-4 py-3 ring-1 ring-brand-100">
                      <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand-700/70">{k}</dt>
                      <dd className="mt-0.5 text-sm font-bold text-slate-900">{v}</dd>
                    </div>
                  ))}
                </dl>

                {role.summary && (
                  <section>
                    <h2 className={jdTitle}><span className={jdDot} />About the role</h2>
                    <p className="mt-2.5 text-[15px] leading-relaxed text-slate-700">{role.summary}</p>
                  </section>
                )}

                {role.skills.length > 0 && (
                  <section>
                    <h2 className={jdTitle}><span className={jdDot} />Key skills</h2>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {role.skills.map((k) => <span key={k} className="rounded-full bg-brand-50 px-3.5 py-1.5 text-[13px] font-semibold text-brand-700 ring-1 ring-brand-100">{k}</span>)}
                    </div>
                  </section>
                )}

                {role.responsibilities.length > 0 && (
                  <section>
                    <h2 className={jdTitle}><span className={jdDot} />Roles &amp; responsibilities</h2>
                    <NumList items={role.responsibilities} />
                  </section>
                )}
                {!!role.requirements?.length && (
                  <section>
                    <h2 className={jdTitle}><span className={jdDot} />Requirements</h2>
                    <NumList items={role.requirements} />
                  </section>
                )}
                {!!role.benefits?.length && (
                  <section>
                    <h2 className={jdTitle}><span className={jdDot} />Benefits</h2>
                    <NumList items={role.benefits} tick />
                  </section>
                )}
                {role.location ? (
                  <section className="flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3.5 ring-1 ring-slate-200">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-brand-600 shadow-sm"><svg {...ico}><path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg></span>
                    <div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Job location</p><p className="text-sm font-bold text-slate-900">{role.location}</p></div>
                  </section>
                ) : null}
                {role.hrPhone ? (
                  <section className="flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3.5 ring-1 ring-slate-200">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-brand-600 shadow-sm"><svg {...ico}><path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" /></svg></span>
                    <div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">HR contact</p><a href={`tel:${role.hrPhone.replace(/[^\d+]/g, "")}`} className="text-sm font-bold text-slate-900 hover:underline">{role.hrPhone}</a></div>
                  </section>
                ) : null}
                {role.aboutCompany ? (
                  <section>
                    <h2 className={jdTitle}><span className={jdDot} />About {role.company || "the company"}</h2>
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">{role.aboutCompany}</p>
                  </section>
                ) : null}
              </div>
            </article>
          )}
        </section>

        {/* 3 · resume */}
        <section ref={resumeRef} className={`scroll-mt-20 border-t border-slate-100 p-5 sm:p-7 ${locked && (step === 1 || !details) ? "hidden" : ""}`}>
          <div className={`flex items-center justify-between gap-3 ${locked ? "hidden" : ""}`}>
            <p className={label}>3 · Resume</p>
          </div>
          <div
            onDragOver={(e) => { if (active) { e.preventDefault(); setDrag(true); } }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); if (active) void pick(e.dataTransfer.files?.[0]); }}
            className={`relative mt-2 flex items-center gap-4 rounded-2xl border-2 border-dashed p-5 transition ${locked ? "hidden" : ""} ${drag ? "border-brand-500 bg-brand-50" : fileName ? "border-emerald-300 bg-emerald-50/50" : "border-slate-200 bg-slate-50/40 hover:border-brand-400"} ${!role ? "opacity-60" : !fileName ? "animate-[pulse_2.4s_ease-in-out_infinite] shadow-[0_0_0_4px_rgba(109,74,255,0.08)]" : ""}`}
          >
            <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white shadow-sm ${fileName ? "text-emerald-600" : "text-brand-600"}`}>
              {reading ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" /> : <svg {...ico} width={22} height={22}><path d={fileName ? "M5 12.5l4.5 4.5L19 7.5" : "M12 16V4m0 0l-4 4m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"} /></svg>}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-800">{fileName || "Drop your resume here or click to upload"}</span>
              <span className="block text-xs text-slate-500">{reading ? "Reading your resume…" : fileName ? "Details filled from your resume" : active ? "PDF, DOCX or TXT · up to 5 MB" : custom ? "Add a title and job description first" : "Choose a role first"}</span>
            </span>
            {!locked && <input ref={fileRef} type="file" name="resume" accept=".pdf,.docx,.txt" disabled={!active} aria-label="Upload resume" className={`absolute inset-0 cursor-pointer opacity-0 ${fileName || !active ? "pointer-events-none" : ""}`} onChange={(e) => void pick(e.target.files?.[0])} />}
            {fileName && !reading && <button type="button" onClick={clear} className="relative z-10 shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100">Change</button>}
          </div>
          <p className={`mt-2 flex items-center gap-1.5 text-xs text-slate-400 ${locked ? "hidden" : ""}`}><svg {...ico} width={13} height={13}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>Your resume is only used to match you with this role.</p>

          {details && (
            <div key={fileName} className="rise mt-4 grid gap-3 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-600">Full name
                <input required name="name" minLength={2} maxLength={80} defaultValue={details.name} className={box} />
              </label>
              <label className="text-xs font-semibold text-slate-600">Email
                <input required type="email" name="email" maxLength={120} defaultValue={details.email} className={box} />
              </label>
              <label className="text-xs font-semibold text-slate-600">Phone
                <input required type="tel" name="phone" maxLength={32} defaultValue={details.phone} className={box} />
              </label>
            </div>
          )}
        </section>
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className={`mt-8 flex flex-col items-center ${locked ? "hidden" : ""}`}>
        <button
          type="submit"
          disabled={!ready || busy}
          className="btn-sheen inline-flex min-w-48 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-fuchsia-500 px-10 py-3.5 text-sm font-bold text-white shadow-lg shadow-brand-600/30 transition hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-40 disabled:shadow-none"
        >
          {busy ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> Submitting…</> : <>Submit</>}
        </button>
      </div>

    </form>
  );
}

function NumList({ items, tick }: { items: string[]; tick?: boolean }) {
  return (
    <ol className="mt-3 list-none space-y-2.5 p-0 text-[15px] leading-relaxed text-slate-700">
      {items.map((x, i) => (
        <li key={`${i}-${x}`} className="flex list-none items-start gap-3">
          {tick
            ? <span aria-hidden className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-600"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
            : <span aria-hidden className="mt-0.5 grid h-5 w-5 shrink-0 select-none place-items-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700 ring-1 ring-brand-100">{i + 1}</span>}
          <span>{x.replace(/^\s*\d+[.)]\s*/, "")}</span>
        </li>
      ))}
    </ol>
  );
}

function Card({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
      <h2 className="flex items-center gap-3 text-[17px] font-bold text-slate-900">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600"><svg {...ico} width={16} height={16}><path d={icon} /></svg></span>{title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function CompanyInfo({ company, about, phone, website, sec }: { company?: string; about?: string; phone?: string; website?: string; sec: string }) {
  const href = website ? (/^https?:\/\//i.test(website) ? website : `https://${website}`) : "";
  const host = (() => { try { return href ? new URL(href).hostname.replace(/^www\./, "") : ""; } catch { return ""; } })();
  return (
    <section className="border-t border-slate-100 pt-6">
      <h3 className={sec}>About company</h3>
      {about ? <p className="whitespace-pre-line text-[15px] leading-7 text-slate-700">{about}</p> : null}
      {(phone || host) && (
        <>
          <dl className="mt-4 grid gap-x-8 gap-y-2 text-[15px] sm:grid-cols-[auto_1fr]">
            {host ? <div className="contents"><dt className="font-semibold text-slate-500">Link:</dt><dd><a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 hover:underline">{host}</a></dd></div> : null}
            {phone ? <div className="contents"><dt className="font-semibold text-slate-500">HR contact:</dt><dd><a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="font-medium text-brand-700 hover:underline">{phone}</a></dd></div> : null}
          </dl>
        </>
      )}
    </section>
  );
}
