import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { BRAND } from "@/components/Logo";
import { serviceFetch } from "@/lib/interviewService";
import { HrNav } from "../HrNav";

export const metadata: Metadata = { title: `Database — ${BRAND}` };

type Search = Promise<Record<string, string | string[] | undefined>>;
type Tables = { table: string; rows: number }[];
type Rows = { table: string; columns: string[]; total: number; rows: (string | number | boolean | null)[][] };

// What each table holds, in plain words.
const ABOUT: Record<string, string> = {
  candidates: "Name, email and phone of everyone who applied",
  applications: "Each application: role, resume score, stage, HR decision",
  jobs: "Roles created by HR",
  job_descriptions: "JD text and skills for each role",
  interview_bookings: "Booked interview slots (Round 1 / Round 2)",
  interview_slots: "Time slots that are taken",
  interviews: "AI interview sessions",
  interview_tokens: "Join links (tokens are hidden)",
  interview_availability: "HR interview days and hours",
  availability_rules: "Weekly rules for those days and hours",
  blocked_dates: "Dates when no interviews happen",
  email_log: "Emails sent (confirmations, invites)",
  interview_reminders: "Reminder emails scheduled",
  security_events: "Rule violations during interviews",
};

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/database" />
      <main className="mx-auto max-w-6xl px-5 py-8 pb-16">
        <h1 className="text-3xl font-bold tracking-tight">Database</h1>
        <p className="mt-1 text-sm text-ink/60">
          Everything stored for this app, read-only. File: <code className="rounded bg-ink/5 px-1.5 py-0.5 text-xs">interview-service/dev.db</code>
        </p>
        <Suspense fallback={<div className="mt-6 rounded-2xl border border-brand-100 bg-white p-10 text-center text-sm text-ink/50">Loading…</div>}>
          <Viewer searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function Viewer({ searchParams }: { searchParams: Search }) {
  await connection();
  const sp = await searchParams;
  const want = String(Array.isArray(sp.t) ? sp.t[0] : sp.t ?? "");
  let tables: Tables;
  try {
    const r = await serviceFetch<Tables>("GET", "/api/hr/db");
    if (!r.ok) throw new Error();
    tables = r.data as unknown as Tables;
  } catch {
    return <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800" role="alert">The interview service is not running, so the database can&apos;t be shown.</div>;
  }
  const first = tables.find((t) => t.rows > 0)?.table ?? tables[0]?.table;
  const active = tables.some((t) => t.table === want) ? want : first;
  let data: Rows | null = null;
  if (active) {
    const r = await serviceFetch<Rows>("GET", `/api/hr/db/${active}?limit=100`);
    if (r.ok) data = r.data as unknown as Rows;
  }

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[260px_1fr]">
      <nav aria-label="Tables" className="rounded-2xl border border-brand-100 bg-white p-2 shadow-sm lg:sticky lg:top-6 lg:self-start">
        {tables.map((t) => (
          <Link
            key={t.table}
            href={`/hr/database?t=${t.table}`}
            className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm transition ${active === t.table ? "bg-brand-50 font-semibold text-brand-700" : "text-ink/70 hover:bg-brand-50/50"}`}
          >
            <span className="truncate">{t.table}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${t.rows ? "bg-brand-100 text-brand-700" : "bg-ink/5 text-ink/40"}`}>{t.rows}</span>
          </Link>
        ))}
      </nav>

      <section className="min-w-0">
        {data && (
          <>
            <h2 className="text-xl font-bold">{data.table}</h2>
            <p className="text-sm text-ink/55">
              {ABOUT[data.table] ?? "Table"} · {data.total} row{data.total === 1 ? "" : "s"}
              {data.total > data.rows.length ? ` (showing first ${data.rows.length})` : ""}
            </p>
            <div className="mt-4 overflow-x-auto rounded-2xl border border-brand-100 bg-white shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-brand-100 bg-brand-50/50 uppercase tracking-wide text-ink/50">
                  <tr>
                    {data.columns.map((c) => (
                      <th key={c} className="whitespace-nowrap px-3 py-2.5 font-semibold">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.length === 0 && (
                    <tr>
                      <td colSpan={data.columns.length} className="px-3 py-10 text-center text-sm text-ink/45">This table is empty.</td>
                    </tr>
                  )}
                  {data.rows.map((row, i) => (
                    <tr key={i} className="border-b border-brand-50 align-top last:border-0 hover:bg-brand-50/30">
                      {row.map((v, j) => (
                        <td key={j} className="max-w-[260px] truncate px-3 py-2 font-mono text-[11px] text-ink/75" title={v === null ? "" : String(v)}>
                          {v === null ? <span className="text-ink/25">null</span> : String(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
