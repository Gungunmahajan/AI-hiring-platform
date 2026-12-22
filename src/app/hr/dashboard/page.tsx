import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { BRAND } from "@/components/Logo";
import { hrScope } from "@/lib/hrAuth";
import { loadApplicants, type Applicant, type Verdict } from "@/lib/hrData";
import { serviceFetch } from "@/lib/interviewService";
import { HrNav } from "../HrNav";

export const metadata: Metadata = { title: `Dashboard — ${BRAND}` };

type Analytics = {
  totals: { candidates: number; applications: number; selected: number; rejected: number };
  visits: { pageviews: number; visitors: number; sessions: number; clicks: number };
  per_day: { day: string; visitors: number; pageviews: number }[];
  funnel: { step: string; count: number }[];
};

const RANGES = [7, 30, 90];
const VERDICT: Record<Verdict, { label: string; bar: string; badge: string }> = {
  passed: { label: "Selected", bar: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" },
  pending: { label: "In progress", bar: "bg-brand-500", badge: "bg-brand-50 text-brand-700 ring-1 ring-brand-100" },
  review: { label: "Needs HR action", bar: "bg-amber-400", badge: "bg-amber-50 text-amber-700 ring-1 ring-amber-200" },
  rejected: { label: "Rejected", bar: "bg-rose-400", badge: "bg-rose-50 text-rose-700 ring-1 ring-rose-200" },
};
const ICON = {
  apps: "M9 12h6M9 16h6M9 8h6M5 3h14a1 1 0 011 1v16a1 1 0 01-1 1H5a1 1 0 01-1-1V4a1 1 0 011-1z",
  star: "M12 2l3 6.5 7 .9-5.2 4.8 1.4 7L12 17.8 5.8 21.2l1.4-7L2 9.4l7-.9z",
  mic: "M12 14a3 3 0 003-3V6a3 3 0 10-6 0v5a3 3 0 003 3zM19 11a7 7 0 01-14 0M12 18v3",
  check: "M5 13l4 4L19 7",
  alert: "M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z",
  eye: "M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12zM12 15a3 3 0 100-6 3 3 0 000 6z",
};

export default function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/dashboard" />
      <main className="mx-auto max-w-6xl px-5 py-8 pb-16">
        <Suspense fallback={<p className="text-sm text-ink/50">Loading…</p>}>
          <Body searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = await searchParams;
  const days = RANGES.includes(Number(sp.days)) ? Number(sp.days) : 30;
  const [an, ap] = await Promise.all([
    serviceFetch<Analytics>("GET", `/api/hr/analytics?days=${days}`).catch(() => null),
    hrScope().then((s) => loadApplicants(s?.companyId)),
  ]);
  if (!ap.ok) return <p className="rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200">{ap.error}</p>;
  const a = an && an.ok ? an.data : null;
  const rows = ap.rows;

  const by = (v: Verdict) => rows.filter((r) => r.verdict === v).length;
  const shortlisted = rows.filter((r) => r.band === "shortlisted").length;
  const r1 = rows.filter((r) => r.rounds.technical?.status === "completed").length;
  const r2 = rows.filter((r) => r.rounds.hr?.status === "completed").length;
  const total = rows.length || 1;

  const perRole = [...rows.reduce((m, r) => m.set(r.jobTitle, (m.get(r.jobTitle) ?? 0) + 1), new Map<string, number>())].sort((x, y) => y[1] - x[1]).slice(0, 8);
  const buckets = [
    { k: "9 - 10", n: rows.filter((r) => (r.score10 ?? -1) >= 9).length, c: "bg-emerald-500" },
    { k: "7 - 8.9", n: rows.filter((r) => (r.score10 ?? -1) >= 7 && (r.score10 ?? 0) < 9).length, c: "bg-brand-500" },
    { k: "5 - 6.9", n: rows.filter((r) => (r.score10 ?? -1) >= 5 && (r.score10 ?? 0) < 7).length, c: "bg-amber-400" },
    { k: "Below 5", n: rows.filter((r) => r.score10 !== null && r.score10 < 5).length, c: "bg-rose-400" },
  ];
  const needs = rows.filter((r) => r.verdict === "review").slice(0, 5);
  const latest = rows.slice(0, 7);

  const funnel = [
    ...(a ? a.funnel.slice(0, 3) : []),
    { step: "Applied", count: rows.length },
    { step: "Shortlisted", count: shortlisted },
    { step: "Round 1 done", count: r1 },
    { step: "Round 2 done", count: r2 },
    { step: "Selected", count: by("passed") },
  ];
  const fTop = Math.max(1, ...funnel.map((f) => f.count));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-ink/60">Everyone who applied and where they are in the hiring process.</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-white p-1 ring-1 ring-slate-200">
          {RANGES.map((d) => (
            <Link key={d} href={`/hr/dashboard?days=${d}`} className={`rounded-md px-3.5 py-1.5 text-sm font-medium ${d === days ? "bg-brand-600 text-white" : "text-ink/60 hover:text-ink"}`}>
              {d} days
            </Link>
          ))}
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Kpi icon={ICON.apps} tone="bg-brand-50 text-brand-600" label="Applications" href="/hr/applicants" value={rows.length} note={`${shortlisted} shortlisted by resume match`} />
        <Kpi icon={ICON.mic} tone="bg-sky-50 text-sky-600" label="Interviews done" href="/hr/interviews" value={`${r1} · ${r2}`} note="Round 1 Skill Showcase · Round 2 Discovery Call" />
        <Kpi icon={ICON.check} tone="bg-emerald-50 text-emerald-600" label="Selected" href="/hr/applicants?v=passed" value={by("passed")} note={`${by("rejected")} rejected`} />
        <Kpi icon={ICON.alert} tone="bg-amber-50 text-amber-600" label="Needs your action" href="/hr/applicants?v=review" value={by("review")} note="resume or interview waiting for HR" />
        <Kpi icon={ICON.star} tone="bg-violet-50 text-violet-600" label="Average resume match" href="/hr/applicants" value={avg(rows)} note="out of 10" />
        <Kpi icon={ICON.eye} tone="bg-slate-100 text-slate-600" label={`Visitors (${days} days)`} value={a?.visits.visitors ?? 0} note={`${a?.visits.pageviews ?? 0} page views · ${a?.visits.clicks ?? 0} clicks`} />
      </div>

      <section className="mt-6 rounded-xl bg-white p-5 ring-1 ring-slate-200">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Where everyone stands</h2>
          <Link href="/hr/applicants" className="text-sm font-medium text-brand-700 hover:underline">All applicants →</Link>
        </div>
        <div className="mt-3 flex h-4 overflow-hidden rounded-full bg-ink/5">
          {(Object.keys(VERDICT) as Verdict[]).map((v) => (
            <div key={v} className={VERDICT[v].bar} style={{ width: `${(by(v) / total) * 100}%` }} title={`${VERDICT[v].label}: ${by(v)}`} />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {(Object.keys(VERDICT) as Verdict[]).map((v) => (
            <span key={v} className="inline-flex items-center gap-2"><i className={`h-2.5 w-2.5 rounded-full ${VERDICT[v].bar}`} />{VERDICT[v].label} <b>{by(v)}</b></span>
          ))}
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Hiring funnel">
          <ul className="space-y-3">
            {funnel.map((f, i) => (
              <li key={f.step}>
                <div className="flex justify-between text-sm">
                  <span>{f.step}</span>
                  <span><b>{f.count}</b>{i > 0 && funnel[i - 1].count > 0 && f.count <= funnel[i - 1].count ? <span className="ml-2 text-xs text-ink/45">{Math.round((f.count / funnel[i - 1].count) * 100)}% of previous</span> : null}</span>
                </div>
                <div className="mt-1 h-2.5 rounded-full bg-ink/5"><div className="h-2.5 rounded-full bg-gradient-to-r from-brand-600 to-brand-400" style={{ width: `${Math.min(100, Math.max(f.count ? 2 : 0, (f.count / fTop) * 100))}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Visitors per day">
          <Chart data={a?.per_day ?? []} />
        </Card>

        <Card title="Applications by role">
          {perRole.length === 0 ? <Empty /> : (
            <ul className="space-y-2.5">
              {perRole.map(([t, n]) => (
                <li key={t} className="text-sm">
                  <div className="flex justify-between gap-3"><span className="truncate">{t}</span><b>{n}</b></div>
                  <div className="mt-1 h-1.5 rounded-full bg-ink/5"><div className="h-1.5 rounded-full bg-brand-400" style={{ width: `${(n / perRole[0][1]) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Resume match scores">
          <ul className="space-y-2.5">
            {buckets.map((b) => (
              <li key={b.k} className="text-sm">
                <div className="flex justify-between"><span>{b.k}</span><b>{b.n}</b></div>
                <div className="mt-1 h-1.5 rounded-full bg-ink/5"><div className={`h-1.5 rounded-full ${b.c}`} style={{ width: `${(b.n / total) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Needs your action">
          {needs.length === 0 ? <p className="text-sm text-ink/50">Nothing is waiting for you.</p> : (
            <ul className="divide-y divide-ink/5">
              {needs.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0"><p className="truncate font-semibold">{r.name}</p><p className="truncate text-xs text-ink/50">{r.jobTitle} · {r.reason}</p></div>
                  <Link href="/hr/applicants?v=review" className="shrink-0 rounded-md bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 ring-1 ring-amber-200 hover:bg-amber-100">Review</Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Latest applicants">
          {latest.length === 0 ? <Empty /> : (
            <ul className="divide-y divide-ink/5">
              {latest.map((r) => <Person key={r.id} r={r} />)}
            </ul>
          )}
        </Card>
      </div>

    </>
  );
}

function avg(rows: Applicant[]) {
  const s = rows.filter((r) => r.score10 !== null);
  return s.length ? (s.reduce((a, r) => a + (r.score10 ?? 0), 0) / s.length).toFixed(1) : "-";
}

function Person({ r }: { r: Applicant }) {
  const v = VERDICT[r.verdict];
  return (
    <li className="flex items-center justify-between gap-3 py-2.5 text-sm">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700">{r.name.slice(0, 1).toUpperCase()}</span>
        <div className="min-w-0"><p className="truncate font-semibold">{r.name}</p><p className="truncate text-xs text-ink/50">{r.jobTitle}{r.score10 !== null ? ` · match ${r.score10}/10` : ""}</p></div>
      </div>
      <span className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium ${v.badge}`}>{v.label}</span>
    </li>
  );
}

function Kpi({ icon, tone, label, value, note, href }: { icon: string; tone: string; label: string; value: number | string; note: string; href?: string }) {
  const body = (
    <>
      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${tone}`}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={icon} /></svg>
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink/45">{label}</p>
        <p className="text-3xl font-bold leading-tight">{value}</p>
        <p className="truncate text-xs text-ink/50">{note}</p>
      </div>
      {href && <svg className="ml-auto shrink-0 text-ink/25 transition group-hover:translate-x-0.5 group-hover:text-brand-600" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>}
    </>
  );
  const cls = "flex items-center gap-4 rounded-xl bg-white p-5 ring-1 ring-slate-200";
  return href ? <Link href={href} className={`group ${cls} transition hover:ring-brand-300`}>{body}</Link> : <div className={cls}>{body}</div>;
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
      <h2 className="mb-4 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}
const Empty = () => <p className="text-sm text-ink/45">Nothing yet.</p>;

// A small line chart with grid lines, drawn as SVG on the server.
function Chart({ data }: { data: { day: string; visitors: number; pageviews: number }[] }) {
  if (data.length === 0) return <p className="text-sm text-ink/45">No visits yet. Visits are counted from now on.</p>;
  const W = 520, H = 180, P = 28;
  const max = Math.max(3, ...data.map((d) => d.pageviews));
  const x = (i: number) => (data.length === 1 ? W / 2 : P + (i * (W - P * 2)) / (data.length - 1));
  const y = (v: number) => H - P - (v / max) * (H - P * 2);
  const line = (k: "visitors" | "pageviews") => data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d[k])}`).join(" ");
  const area = `${line("pageviews")} L${x(data.length - 1)},${H - P} L${x(0)},${H - P} Z`;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Visitors and page views per day">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={P} x2={W - P} y1={y(max * t)} y2={y(max * t)} stroke="currentColor" className="text-ink/10" />
            <text x={P - 6} y={y(max * t) + 4} textAnchor="end" className="fill-ink/40" fontSize="10">{Math.round(max * t)}</text>
          </g>
        ))}
        <path d={area} className="fill-brand-500/10" />
        <path d={line("pageviews")} fill="none" className="stroke-brand-500" strokeWidth="2.5" strokeLinejoin="round" />
        <path d={line("visitors")} fill="none" className="stroke-emerald-500" strokeWidth="2.5" strokeLinejoin="round" />
        {data.map((d, i) => <circle key={d.day} cx={x(i)} cy={y(d.pageviews)} r="3.5" className="fill-brand-500"><title>{`${d.day}: ${d.pageviews} page views, ${d.visitors} visitors`}</title></circle>)}
        {data.length > 0 && [...new Set([0, data.length - 1])].map((i) => <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 && data.length > 1 ? "start" : data.length === 1 ? "middle" : "end"} className="fill-ink/45" fontSize="10">{data[i].day.slice(5)}</text>)}
      </svg>
      <div className="mt-2 flex gap-5 text-xs text-ink/60"><span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-brand-500" />Page views</span><span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-slate-400" />Visitors</span></div>
    </div>
  );
}
