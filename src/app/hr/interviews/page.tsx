import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { listInterviews } from "@/lib/interviewStore";
import { filterInterviews } from "@/lib/hrScopeData";
import { HrNav } from "../HrNav";

export const metadata: Metadata = { title: "AI interviews — AI Recruit HR" };

const REC: Record<string, string> = { strong_yes: "Strong yes", yes: "Yes", maybe: "Maybe", no: "No" };
const STATUS: Record<string, string> = {
  scheduled: "bg-sky-100 text-sky-800",
  in_progress: "bg-amber-100 text-amber-800",
  completed: "bg-emerald-100 text-emerald-800",
  terminated: "bg-red-100 text-red-800",
  expired: "bg-ink/10 text-ink/60",
};

export default function HrInterviews() {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/interviews" />
      <main className="mx-auto max-w-6xl px-5 py-8 pb-16">
        <h1 className="text-2xl font-bold tracking-tight">Interviews</h1>
        <p className="mt-1 text-sm text-ink/55">Scheduled, live and completed AI interviews. Click a name to see the report, answers and recording.</p>
        <Suspense fallback={<div className="mt-6 rounded-xl bg-white p-10 text-center text-sm text-ink/45 ring-1 ring-slate-200">Loading interviews…</div>}>
          <InterviewTable />
        </Suspense>
        <details className="mt-6 rounded-xl bg-white px-5 py-3 text-sm ring-1 ring-slate-200">
          <summary className="cursor-pointer select-none font-semibold text-ink/75">Where is this saved?</summary>
          <dl className="mt-3 grid gap-x-6 gap-y-2 pb-1 text-ink/65 sm:grid-cols-[190px_1fr]">
            <dt className="font-semibold text-ink/80">Interview recording</dt>
            <dd>Folder <code className="rounded bg-ink/5 px-1.5 py-0.5 text-xs">data/recordings/</code>, one video file per interview. Play or download it inside the interview report.</dd>
            <dt className="font-semibold text-ink/80">Questions, answers, score, report</dt>
            <dd>File <code className="rounded bg-ink/5 px-1.5 py-0.5 text-xs">data/interviews.json</code></dd>
            <dt className="font-semibold text-ink/80">Candidate, resume, booking, join link</dt>
            <dd>Database <code className="rounded bg-ink/5 px-1.5 py-0.5 text-xs">interview-service/dev.db</code> (tables candidates, applications, interview_bookings)</dd>
          </dl>
        </details>
      </main>
    </div>
  );
}

async function InterviewTable() {
  await connection(); // always read fresh data at request time
  const list = await filterInterviews(await listInterviews());
  return (
        <div className="mt-6 overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wide text-ink/45">
              <tr>
                <th className="px-5 py-3">Candidate</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Slot</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Score</th>
                <th className="px-5 py-3">Integrity</th>
                <th className="px-5 py-3">AI recommendation</th>
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-ink/45">No interviews yet.</td></tr>
              )}
              {list.map((i) => (
                <tr key={i.id} className="border-b border-line last:border-0 hover:bg-paper/60">
                  <td className="px-5 py-3">
                    <Link href={`/hr/interviews/${i.id}`} className="font-semibold hover:text-brand-600">{i.candidateName}</Link>
                    <p className="text-xs text-ink/45">{i.candidateEmail}</p>
                  </td>
                  <td className="px-5 py-3">{i.jobTitle}</td>
                  <td className="px-5 py-3 whitespace-nowrap">{new Date(i.scheduledAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                  <td className="px-5 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[i.status]}`}>{i.status.replace("_", " ")}</span></td>
                  <td className="px-5 py-3 font-semibold">{i.report ? `${i.report.overall}%` : "—"}</td>
                  <td className="px-5 py-3">{i.report ? `${i.report.integrity}%` : i.warnings ? `${i.warnings} warning(s)` : "—"}</td>
                  <td className="px-5 py-3">{i.report ? REC[i.report.recommendation] : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
  );
}
