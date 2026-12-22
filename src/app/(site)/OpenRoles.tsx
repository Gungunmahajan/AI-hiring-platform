"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

export type OpenRole = { id: string; company?: string; title: string; category: string; mode: string; type: string; exp?: string; summary: string; location?: string; salary?: string; salMin?: number; salMax?: number };
const PAGE = 18;

// Main Indian cities, so "Use my location" can name the nearest one without sending the position to any service.
const CITIES: [string, number, number][] = [
  ["Delhi", 28.61, 77.21], ["Gurugram", 28.46, 77.03], ["Noida", 28.54, 77.39], ["Mumbai", 19.08, 72.88], ["Pune", 18.52, 73.86],
  ["Bengaluru", 12.97, 77.59], ["Hyderabad", 17.39, 78.49], ["Chennai", 13.08, 80.27], ["Kolkata", 22.57, 88.36], ["Ahmedabad", 23.02, 72.57],
  ["Jaipur", 26.91, 75.79], ["Chandigarh", 30.73, 76.78], ["Lucknow", 26.85, 80.95], ["Indore", 22.72, 75.86], ["Kochi", 9.93, 76.27],
  ["Coimbatore", 11.02, 76.96], ["Nagpur", 21.15, 79.09], ["Bhopal", 23.26, 77.41], ["Surat", 21.17, 72.83], ["Vadodara", 22.31, 73.18],
  ["Visakhapatnam", 17.69, 83.22], ["Patna", 25.59, 85.14], ["Bhubaneswar", 20.3, 85.82], ["Thiruvananthapuram", 8.52, 76.94], ["Mysuru", 12.3, 76.64],
];
function nearestCity(lat: number, lon: number): string {
  const rad = (d: number) => (d * Math.PI) / 180;
  let best = CITIES[0][0], bd = Infinity;
  for (const [n, la, lo] of CITIES) {
    const a = Math.sin(rad(la - lat) / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(la)) * Math.sin(rad(lo - lon) / 2) ** 2;
    if (a < bd) { bd = a; best = n; }
  }
  return best;
}

// First page: the roles HR has published, one card each. The candidate picks the role they want to interview for;
// "Apply now" opens that role's form (its job description + resume upload).
export function OpenRoles({ roles }: { roles: OpenRole[] }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [loc, setLoc] = useState("");
  const [dept, setDept] = useState("");
  const [locMsg, setLocMsg] = useState("");
  const [locating, setLocating] = useState(false);
  const cities = useMemo(() => [...new Set(roles.map((r) => r.location?.trim()).filter((x): x is string => !!x))].sort(), [roles]);
  const depts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of roles) if (r.category) m.set(r.category, (m.get(r.category) ?? 0) + 1);
    return [...m.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  }, [roles]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const l = loc.trim().toLowerCase();
    return roles.filter((r) => {
      if (q && !`${r.title} ${r.company ?? ""} ${r.category}`.toLowerCase().includes(q)) return false;
      // remote roles fit any city
      if (l && !(r.location ?? "").toLowerCase().includes(l) && !/remote/i.test(r.mode)) return false;
      if (dept && r.category !== dept) return false;
      return true;
    });
  }, [roles, query, loc, dept]);
  const useMyLocation = () => {
    if (!navigator.geolocation) { setLocMsg("Your browser can't share location. Type your city instead."); return; }
    setLocating(true); setLocMsg("");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const city = nearestCity(p.coords.latitude, p.coords.longitude);
        setLoc(city); setLimit(PAGE); setLocating(false); setLocMsg(`Showing roles near ${city}`);
      },
      () => { setLocating(false); setLocMsg("Location is blocked. Allow it in the browser or type your city."); },
      { timeout: 10000, maximumAge: 600000 },
    );
  };
  return (
    <section className="mx-auto max-w-6xl pb-20 pt-8 sm:pt-12">
      <div className="text-center">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-600">Open roles</p>
        <h1 className="mt-2 text-balance text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">Choose the role you want to interview for</h1>
        <p className="mx-auto mt-3 max-w-xl text-sm text-slate-600 sm:text-base">Pick a job, read its description, upload your resume and take your AI interview.</p>
      </div>
      {depts.length > 1 && (
        <div className="mx-auto mt-6 flex max-w-3xl flex-wrap justify-center gap-2" role="group" aria-label="Department">
          {[["", roles.length] as [string, number], ...depts].map(([d, n]) => (
            <button key={d || "all"} type="button" onClick={() => { setDept(d); setLimit(PAGE); }} aria-pressed={dept === d}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${dept === d ? "border-brand-600 bg-brand-600 text-white" : "border-white bg-white/90 text-slate-700 hover:bg-brand-50"}`}>
              {d || "All"} <span className={dept === d ? "text-white/80" : "text-slate-400"}>{n}</span>
            </button>
          ))}
        </div>
      )}
      <div className="mx-auto mt-4 max-w-md">
        <label className="relative block">
          <svg className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} placeholder="Search roles" aria-label="Search roles" className="w-full rounded-xl border border-white bg-white/90 py-3 pl-10 pr-3 text-sm shadow-sm outline-none transition focus:ring-4 focus:ring-brand-100" />
        </label>
        <div className="mt-3">
          <div className="relative">
            <input value={loc} onChange={(e) => { setLoc(e.target.value); setLocMsg(""); setLimit(PAGE); }} list="role-cities" placeholder="Location (city)" aria-label="Location" className="w-full rounded-xl border border-white bg-white/90 py-3 pl-3 pr-10 text-sm shadow-sm outline-none transition focus:ring-4 focus:ring-brand-100" />
            <datalist id="role-cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
            <button type="button" onClick={useMyLocation} disabled={locating} title="Use my current location" aria-label="Use my current location" className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-brand-600 transition hover:bg-brand-50 disabled:opacity-50">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="7" /></svg>
            </button>
          </div>
        </div>
        {locMsg && <p className="mt-2 text-center text-xs text-slate-500">{locMsg}</p>}
        <p className="mt-2 text-center text-xs text-slate-400">{shown.length} open role{shown.length === 1 ? "" : "s"}</p>
      </div>
      {shown.length === 0 ? (
        <p className="mt-8 rounded-2xl bg-white/70 p-8 text-center text-sm text-slate-500">{roles.length ? "No roles match your filters." : "No open roles right now. Please check back soon."}</p>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.slice(0, limit).map((r) => (
            <li key={r.id} className="flex flex-col rounded-2xl border border-white bg-white/85 p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              {r.company && <p className="text-xs font-semibold text-brand-600">{r.company}</p>}
              <h2 className="mt-0.5 text-lg font-bold leading-snug text-slate-900">{r.title}</h2>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold text-slate-600">
                {[r.category, r.type, r.mode, r.location ?? "", r.exp ? `${r.exp} exp` : "", r.salary ?? ""].filter(Boolean).map((t) => <span key={t} className="rounded-full bg-slate-100 px-2.5 py-1">{t}</span>)}
              </div>
              <p className="mt-3 line-clamp-3 flex-1 text-sm leading-relaxed text-slate-600">{r.summary}</p>
              <Link href={`/apply?role=${encodeURIComponent(r.id)}`} className="btn-sheen mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-fuchsia-500 px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-brand-600/25 transition hover:-translate-y-0.5">
                Apply now →
              </Link>
            </li>
          ))}
        </ul>
      )}
      {shown.length > limit && (
        <div className="mt-6 text-center"><button type="button" onClick={() => setLimit((l) => l + PAGE)} className="rounded-full border border-brand-200 bg-white px-6 py-2.5 text-sm font-semibold text-brand-700 shadow-sm hover:bg-brand-50">Load more roles</button></div>
      )}
    </section>
  );
}
