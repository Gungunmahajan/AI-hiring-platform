import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PublishToggle } from "./PublishToggle";
import { connection } from "next/server";
import { Suspense } from "react";
import { hrScope } from "@/lib/hrAuth";
import { loadApplicants } from "@/lib/hrData";
import { listPositions } from "@/lib/positions";
import { HrNav } from "../HrNav";

export const metadata: Metadata = { title: "Jobs — HR" };

type Search = Promise<{ [k: string]: string | string[] | undefined }>;

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/positions" />
      <main className="mx-auto max-w-6xl px-5 py-8 pb-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Jobs</h1>
            <p className="mt-1 text-sm text-ink/55">Your company&apos;s jobs. Add a JD, set the interview questions, publish.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a href="/" target="_blank" rel="noreferrer" title="Opens the page candidates see, in a new tab" className="inline-flex items-center gap-2 rounded-xl border border-brand-200 bg-white px-4 py-2.5 text-sm font-semibold text-brand-700 shadow-sm hover:bg-brand-50">
              <span aria-hidden className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.2)]" />View candidate portal <span aria-hidden>↗</span>
            </a>
            <Link href="/hr/positions/new" className="rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600">+ New job</Link>
          </div>
        </div>
        <Suspense fallback={<div className="mt-6 rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-ink/50">Loading jobs…</div>}>
          <List searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function List({ searchParams }: { searchParams: Search }) {
  await connection();
  const sp = await searchParams;
  const onlyLive = sp.show === "live";
  const scope = await hrScope();
  const [jobs, apps] = await Promise.all([listPositions(true, scope?.companyId), loadApplicants(scope?.companyId)]);
  if (jobs.length === 0) redirect("/hr/positions/new"); // a new HR starts in the JD Builder; the overview appears once there is a job
  const count = new Map<string, number>();
  let action = 0;
  if (apps.ok) for (const a of apps.rows) { count.set(a.jobTitle, (count.get(a.jobTitle) ?? 0) + 1); if (a.verdict === "review") action++; }
  const total = apps.ok ? apps.rows.length : 0;
  const live = jobs.filter((j) => j.status === "open").length;
  if (!jobs.length)
    return (
      <div className="mt-8 rounded-3xl border border-dashed border-brand-200 bg-white p-12 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-2xl">📝</span>
        <p className="mt-4 text-lg font-bold">Create your first job</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink/55">Add a job description, set the interview questions, and candidates can apply. The AI interviews them and scores every answer.</p>
        <Link href="/hr/positions/new" className="mt-6 inline-block rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white hover:bg-brand-600">Start with the JD Builder</Link>
      </div>
    );
  const stat = (label: string, value: number, tone: string, href: string, active = false) => {
    const body = (<><p className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-ink/50">{label}<span aria-hidden className="text-base text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-brand-600">→</span></p><p className={`mt-1 text-3xl font-extrabold ${tone}`}>{value}</p></>);
    return <Link href={href} className={`group cursor-pointer rounded-2xl bg-white p-5 ring-1 transition hover:-translate-y-0.5 hover:shadow-md hover:ring-brand-300 ${active ? "ring-2 ring-brand-500" : "ring-slate-200"}`}>{body}</Link>;
  };
  return (
    <>
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {stat("Live jobs", live, "text-emerald-600", onlyLive ? "/hr/positions" : "/hr/positions?show=live", onlyLive)}
        {stat("Applicants", total, "text-brand-700", "/hr/applicants")}
        {stat("Need your action", action, action ? "text-amber-600" : "text-ink/40", "/hr/applicants?v=review")}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {jobs.filter((j) => !onlyLive || j.status === "open").map((j) => (
          <article key={j.id} className={`relative flex flex-col overflow-hidden rounded-2xl bg-white p-5 pl-6 ring-1 ring-slate-200 transition hover:shadow-md hover:ring-brand-300 before:absolute before:inset-y-0 before:left-0 before:w-1.5 ${j.status === "open" ? "before:bg-emerald-400" : "before:bg-slate-300"}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold"><Link href={`/hr/positions/${j.id}/flow`} className="after:absolute after:inset-0 after:content-[''] hover:text-brand-700" title="Open this job (starts at the JD Builder)">{j.title}</Link></h2>
                <p className="text-xs text-ink/50">{[j.team, j.employmentType, j.config.workMode].filter(Boolean).join(" · ")}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${j.status === "open" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{j.status === "open" ? "Published" : "Draft"}</span>
            </div>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink/60"><b className="text-ink">{count.get(j.title) ?? 0}</b> applicants{j.config.location && <span className="text-ink/45">· {j.config.location}</span>}</p>
            <div className="relative z-10 mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4 text-xs font-semibold">
              <Link href={`/hr/positions/${j.id}/flow`} className="rounded-full bg-brand-600 px-4 py-1.5 text-white hover:bg-brand-700" title="Opens step 1 (JD Builder); the other steps are at the top">Edit</Link>
              {j.status === "open"
                ? <a href={`/apply?role=${encodeURIComponent(j.id)}`} target="_blank" rel="noreferrer" title="Open this job the way a candidate sees it" className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-emerald-700 hover:bg-emerald-100">View live ↗</a>
                : <span className="self-center text-ink/40" title="Publish this job to show it to candidates">Not live yet</span>}
              <span className="ml-auto flex gap-2">
                <Link href={`/hr/applicants?job=${encodeURIComponent(j.title)}`} className="rounded-full border border-ink/15 px-3 py-1.5 text-ink/70 hover:bg-slate-50">Applicants</Link>
                <PublishToggle id={j.id} open={j.status === "open"} />
              </span>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
