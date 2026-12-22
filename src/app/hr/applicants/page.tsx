import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { BRAND } from "@/components/Logo";
import { hrScope } from "@/lib/hrAuth";
import { loadApplicants, type Applicant, type Verdict } from "@/lib/hrData";
import { HrNav } from "../HrNav";
import { hrAction } from "./actions";

export const metadata: Metadata = { title: `Applicants — ${BRAND}` };

type Search = Promise<Record<string, string | string[] | undefined>>;

const STATUS: Record<Verdict, string> = { passed: "Selected", rejected: "Rejected", review: "Needs HR action", pending: "In progress" };
const FILTERS: { key: "all" | Verdict; label: string }[] = [
  { key: "all", label: "All" },
  { key: "review", label: "Needs action" },
  { key: "pending", label: "In progress" },
  { key: "passed", label: "Selected" },
  { key: "rejected", label: "Rejected" },
];

// Plain list: who applied, how to reach them, for which role, their resume, and where they are. Scores live in Interviews.
export default function Applicants({ searchParams }: { searchParams: Search }) {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/applicants" />
      <main className="mx-auto max-w-6xl px-5 py-8 pb-16">
        <h1 className="text-2xl font-bold tracking-tight">Applicants</h1>
        <p className="mt-1 text-sm text-ink/55">Name, contact details and resume of everyone who applied.</p>
        <Suspense fallback={<div className="mt-6 rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-ink/50">Loading applicants…</div>}>
          <Board searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function Board({ searchParams }: { searchParams: Search }) {
  await connection(); // fresh data on every request
  const sp = await searchParams;
  const q = String(Array.isArray(sp.v) ? sp.v[0] : sp.v ?? "all");
  const res = await loadApplicants((await hrScope())?.companyId);
  if (!res.ok) return <div className="mt-6 rounded-lg border border-slate-300 bg-white p-6 text-sm" role="alert">{res.error}</div>;
  const job = String(Array.isArray(sp.job) ? sp.job[0] : sp.job ?? "");
  const rows = job ? res.rows.filter((r) => r.jobTitle === job) : res.rows;
  const count = (v: Verdict) => rows.filter((r) => r.verdict === v).length;
  const active = FILTERS.some((f) => f.key === q) ? q : "all";
  const shown = active === "all" ? rows : rows.filter((r) => r.verdict === active);

  return (
    <>
      {job && <p className="mt-4 text-sm text-ink/60">Showing applicants for <b>{job}</b>. <Link href="/hr/applicants" className="font-semibold text-brand-700 hover:underline">Show all</Link></p>}
      <nav className="mt-6 flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-200 text-sm" aria-label="Filter applicants">
        {FILTERS.map((f) => (
          <Link key={f.key} href={f.key === "all" ? "/hr/applicants" : `/hr/applicants?v=${f.key}`} aria-current={active === f.key} className={`-mb-px border-b-2 pb-2.5 font-medium transition ${active === f.key ? "border-brand-600 text-brand-700" : "border-transparent text-ink/50 hover:text-ink"}`}>
            {f.label} <span className="ml-1 text-ink/40">{f.key === "all" ? rows.length : count(f.key)}</span>
          </Link>
        ))}
      </nav>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-brand-100/80 bg-white shadow-[0_18px_40px_-24px_rgba(79,70,229,0.25)]">
        <table className="w-full min-w-[980px] table-fixed text-left text-sm">
          <thead className="border-b border-brand-100 bg-brand-50/50 text-[11px] uppercase tracking-wider text-ink/50">
            <tr>
              <th className="px-3 py-3 font-semibold">Name</th>
              <th className="px-3 py-3 font-semibold">Contact</th>
              <th className="px-3 py-3 font-semibold">Role</th>
              <th className="px-3 py-3 font-semibold">Applied</th>
              <th className="px-3 py-3 font-semibold">Resume</th>
              <th className="px-3 py-3 font-semibold">Scores &amp; recording</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-12 text-center text-ink/45">{rows.length === 0 ? "No applications yet." : "No applicants in this group."}</td></tr>
            )}
            {shown.map((r) => <Row key={r.id} r={r} />)}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Act({ id, action, label }: { id: string; action: string; label: string }) {
  return (
    <form action={hrAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      <button className="whitespace-nowrap rounded-full border border-ink/15 px-3 py-1 text-xs font-semibold text-ink/75 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700">{label}</button>
    </form>
  );
}

function Row({ r }: { r: Applicant }) {
  const report = r.rounds.hr?.interviewId ?? r.rounds.technical?.interviewId ?? null;
  return (
    <tr className="align-top transition hover:bg-brand-50/40">
      <td className="px-3 py-3.5 font-semibold">
        {report ? <Link href={`/hr/interviews/${report}`} className="hover:underline">{r.name}</Link> : r.name}
      </td>
      <td className="px-3 py-3.5 text-ink/65 [overflow-wrap:anywhere]">
        <p className="break-all">{r.email}</p>
        {r.phone && <p className="text-xs text-ink/45">{r.phone}</p>}
      </td>
      <td className="px-3 py-3.5">{r.jobTitle}</td>
      <td className="whitespace-nowrap px-3 py-3.5 text-ink/55">{new Date(r.submittedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</td>
      <td className="px-3 py-3.5">
        {r.hasResume ? <a href={`/hr/applicants/${r.id}/resume`} target="_blank" rel="noreferrer" className="font-medium underline-offset-2 hover:underline">View resume</a> : <span className="text-ink/35">—</span>}
      </td>
      <td className="px-3 py-3.5 text-xs">
        <p className="text-ink/60">Resume {r.score10 !== null ? `${r.score10}/10` : "—"}</p>
        {([["Round 1", r.rounds.technical], ["Round 2", r.rounds.hr]] as const).map(([label, rd]) => rd && (
          <p key={label} className="mt-0.5">
            <span className="text-ink/60">{label} {rd.score10 !== null ? `${rd.score10}/10` : rd.status === "completed" ? "done" : "booked"}</span>{" "}
            <Link href={`/hr/interviews/${rd.interviewId}`} className="font-semibold text-brand-700 hover:underline">Report &amp; recording</Link>
          </p>
        ))}
      </td>
      <td className="px-3 py-3.5">
        <p className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.verdict === "passed" ? "bg-emerald-50 text-emerald-700" : r.verdict === "rejected" ? "bg-red-50 text-red-700" : r.verdict === "review" ? "bg-amber-50 text-amber-700" : "bg-brand-50 text-brand-700"}`}>{STATUS[r.verdict]}</p>
        <p className="max-w-[16rem] text-xs text-ink/45">{r.reason}</p>
      </td>
      <td className="px-3 py-3.5">
        {!r.finalDecision && (
          <div className="flex flex-wrap justify-end gap-1.5">
            {r.canShortlist && <Act id={r.id} action="shortlist" label="Allow Round 1" />}
            {r.canInvite && <Act id={r.id} action="invite" label="Invite to Discovery Call" />}
            <Act id={r.id} action="selected" label="Select" />
            <Act id={r.id} action="rejected" label="Reject" />
          </div>
        )}
      </td>
    </tr>
  );
}
