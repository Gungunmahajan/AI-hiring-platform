import type { Metadata } from "next";
import Link from "next/link";
import { CopyLink } from "./CopyLink";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { canSee, hrScope } from "@/lib/hrAuth";
import { loadApplicants, type Verdict } from "@/lib/hrData";
import { listInterviews } from "@/lib/interviewStore";
import { getPosition, listPositions } from "@/lib/positions";
import { HrNav } from "../../../HrNav";

export const metadata: Metadata = { title: "Job dashboard — HR" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/positions" />
      <main className="mx-auto max-w-6xl px-4 py-8 pb-24 sm:px-6">
        <Suspense fallback={<p className="text-sm text-ink/50">Loading…</p>}>
          <Body params={params} />
        </Suspense>
      </main>
    </div>
  );
}

const STATUS: Record<Verdict, { label: string; cls: string }> = {
  passed: { label: "Selected", cls: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "Rejected", cls: "bg-rose-50 text-rose-700" },
  review: { label: "Needs HR action", cls: "bg-amber-50 text-amber-700" },
  pending: { label: "In progress", cls: "bg-sky-50 text-sky-700" },
};
const score = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toFixed(1));

async function Body({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const scope = await hrScope();
  const p = await getPosition(id);
  if (!p || !scope || !canSee(scope, p.companyId)) notFound();

  const [ap, all, jobs] = await Promise.all([loadApplicants(scope.companyId), listInterviews().catch(() => []), listPositions(true, scope.companyId).catch(() => [])]);
  const rows = ap.ok ? ap.rows.filter((r) => r.jobId === p.id) : [];
  const live = all.filter((i) => i.jobId === p.id && i.status === "in_progress");
  const done = all.filter((i) => i.jobId === p.id && (i.status === "completed" || i.status === "terminated")).length;
  const by = (v: Verdict) => rows.filter((r) => r.verdict === v).length;
  const shortlisted = rows.filter((r) => r.band === "shortlisted").length;

  const jobQ = `job=${encodeURIComponent(p.title)}`;
  const count = (jobId: string) => (ap.ok ? ap.rows.filter((r) => r.jobId === jobId).length : 0);
  const liveJobs = jobs.filter((j) => j.status === "open");
  const kpis: [string, number, string, string][] = [
    ["Applications", rows.length, "bg-brand-50 text-brand-700", `/hr/applicants?${jobQ}`],
    ["Shortlisted", shortlisted, "bg-violet-50 text-violet-700", `/hr/applicants?${jobQ}`],
    ["Interviewing now", live.length, "bg-sky-50 text-sky-700", "/hr/interviews"],
    ["Interviews done", done, "bg-slate-100 text-slate-700", "/hr/interviews"],
    ["Needs your action", by("review"), "bg-amber-50 text-amber-700", `/hr/applicants?${jobQ}&v=review`],
    ["Selected", by("passed"), "bg-emerald-50 text-emerald-700", `/hr/applicants?${jobQ}&v=passed`],
  ];
  const btn = "rounded-xl border border-ink/15 bg-white px-4 py-2 text-sm font-semibold text-ink transition hover:border-brand-300 hover:text-brand-700";

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-brand-700">Job dashboard</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h1>
          <p className="mt-1 text-sm text-ink/60">
            <Link href={`/apply?role=${p.id}`} target="_blank" title="Open the live job page" className="mr-2 inline-block hover:opacity-80"><span className={`mr-2 rounded-full px-2.5 py-0.5 text-xs font-bold ${p.status === "open" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{p.status === "open" ? "Live" : "Draft"}</span></Link>
            {[p.team, p.config.location].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/apply?role=${p.id}`} target="_blank" className={btn}>See as candidate</Link>
          <Link href={`/hr/positions/${p.id}/process`} className={btn}>Edit flow</Link>
          <Link href={`/hr/positions/${p.id}`} className={btn}>Edit JD</Link>
        </div>
      </div>

      {liveJobs.length > 0 && (
        <nav aria-label="Live jobs" className="mt-6">
          <p className="text-xs font-bold uppercase tracking-wide text-ink/45">Live jobs ({liveJobs.length}), click one to see its dashboard</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {liveJobs.map((j) => (
              <Link key={j.id} href={`/hr/positions/${j.id}/dashboard`} aria-current={j.id === p.id ? "page" : undefined} className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${j.id === p.id ? "border-brand-600 bg-brand-600 text-white" : "border-ink/15 bg-white text-ink hover:border-brand-300 hover:text-brand-700"}`}>
                {j.title}
                <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${j.id === p.id ? "bg-white/20" : "bg-brand-50 text-brand-700"}`}>{count(j.id)}</span>
              </Link>
            ))}
          </div>
        </nav>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map(([label, n, tone, href]) => (
          <Link key={label} href={href} className="block rounded-2xl border border-ink/10 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow-md">
            <p className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${tone}`}>{label}</p>
            <p className="mt-2 text-3xl font-extrabold">{n}</p>
          </Link>
        ))}
      </div>

      <section className="mt-6 rounded-2xl border border-ink/10 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold">Live job page</h2>
        {p.status === "open" ? (
          <p className="mt-1 text-sm text-ink/60">This job is live. Candidates open it with this link, read the job and apply.</p>
        ) : (
          <p className="mt-1 text-sm text-amber-700">This job is not live yet, so candidates cannot see it. Publish it from the Jobs page first.</p>
        )}
        <CopyLink path={`/apply?role=${p.id}`} />
      </section>

      <section className="mt-6 rounded-2xl border border-ink/10 bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-base font-bold">
          {live.length > 0 && <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" aria-hidden />}Live interviews
        </h2>
        {live.length === 0 ? (
          <p className="mt-2 text-sm text-ink/50">Nobody is in an interview right now.</p>
        ) : (
          <ul className="mt-3 divide-y divide-ink/10">
            {live.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <span><b>{i.candidateName}</b> <span className="text-ink/50">· {i.round === "hr" ? "Round 2" : "Round 1"} · question {Math.min(i.currentIndex + 1, i.questions.length)} of {i.questions.length}</span></span>
                <Link href={`/hr/interviews/${i.id}/live`} className="font-semibold text-brand-700 hover:underline">Watch live →</Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 rounded-2xl border border-ink/10 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold">Candidates ({rows.length})</h2>
        {rows.length === 0 ? (
          <p className="mt-2 text-sm text-ink/50">No one has applied yet. Share the candidate link to get applications.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-ink/45">
                <tr><th className="py-2 pr-3">Candidate</th><th className="pr-3">Resume match</th><th className="pr-3">Round 1</th><th className="pr-3">Round 2</th><th className="pr-3">Status</th><th>Details</th></tr>
              </thead>
              <tbody className="divide-y divide-ink/10">
                {rows.map((r) => {
                  const last = r.rounds.hr ?? r.rounds.technical;
                  return (
                    <tr key={r.id} className="align-top">
                      <td className="py-3 pr-3">
                        <p className="font-semibold">{last ? <Link href={`/hr/interviews/${last.interviewId}`} className="hover:text-brand-700 hover:underline">{r.name}</Link> : r.hasResume ? <Link href={`/hr/applicants/${r.id}/resume`} target="_blank" className="hover:text-brand-700 hover:underline">{r.name}</Link> : r.name}</p>
                        <p className="text-xs text-ink/50"><a href={`mailto:${r.email}`} className="hover:text-brand-700 hover:underline">{r.email}</a>{r.phone ? <> · <a href={`tel:${r.phone}`} className="hover:text-brand-700 hover:underline">{r.phone}</a></> : ""}</p>
                      </td>
                      <td className="pr-3 font-semibold">{score(r.score10)}<span className="text-xs font-normal text-ink/40">/10</span></td>
                      <td className="pr-3">{score(r.rounds.technical?.score10)}</td>
                      <td className="pr-3">{score(r.rounds.hr?.score10)}</td>
                      <td className="pr-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS[r.verdict].cls}`}>{STATUS[r.verdict].label}</span><p className="mt-1 max-w-[220px] text-xs text-ink/50">{r.reason}</p></td>
                      <td className="space-x-3 whitespace-nowrap">
                        {r.hasResume && <Link href={`/hr/applicants/${r.id}/resume`} target="_blank" className="font-semibold text-brand-700 hover:underline">Resume</Link>}
                        {last && <Link href={`/hr/interviews/${last.interviewId}`} className="font-semibold text-brand-700 hover:underline">Report</Link>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 text-sm"><Link href={`/hr/applicants?${jobQ}`} className="font-semibold text-brand-700 hover:underline">Open the full applicants board (shortlist, select, reject) →</Link></p>
      </section>
    </>
  );
}
