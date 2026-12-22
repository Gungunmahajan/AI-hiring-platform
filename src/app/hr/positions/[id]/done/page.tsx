import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { canSee, hrScope } from "@/lib/hrAuth";
import { getPosition } from "@/lib/positions";
import { HrNav } from "../../../HrNav";

export const metadata: Metadata = { title: "Job ready — HR" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/positions" />
      <main className="mx-auto max-w-3xl px-4 py-12 pb-24 sm:px-6">
        <Suspense fallback={<p className="text-sm text-ink/50">Loading…</p>}>
          <Body params={params} />
        </Suspense>
      </main>
    </div>
  );
}

/** 0.25 → "6 hours", 2 → "2 days", 0 → the given word. */
function span(days: number, zero: string) {
  const h = Math.round(days * 24);
  if (h <= 0) return zero;
  if (h % 24 === 0) return `${h / 24} day${h === 24 ? "" : "s"}`;
  return `${h} hour${h === 1 ? "" : "s"}`;
}
const MODE = { video: "Video interview", phone: "Phone call", form: "Survey form" } as const;

async function Body({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const scope = await hrScope();
  const p = await getPosition(id);
  if (!p || !scope || !canSee(scope, p.companyId)) notFound();
  const r = p.config.rounds;
  const rows: { title: string; items: [string, string][] }[] = [
    {
      title: "Round 1 · Skill Showcase",
      items: [
        ["Interview type", MODE[r.technical.mode]],
        ["Passing score", `${r.technical.passMark}/10`],
        ["Book after", span(r.technical.bookWithinDays, "Any time")],
        ["Round 2 invite goes", r.technical.nextRound === "hr_approves" ? "After you approve" : span(r.technical.nextDelayDays, "Right away")],
      ],
    },
    {
      title: "Round 2 · Discovery Call",
      items: r.hr.enabled === false
        ? [["Round 2", "Switched off"]]
        : [
            ["Interview type", MODE[r.hr.mode]],
            ["Passing score", `${r.hr.passMark}/10`],
          ],
    },
    {
      title: "After both rounds",
      items: [
        ["Result mail (selected / not selected)", `${span(r.hr.resultDelayDays, "At once")} after you decide`],
        ["If selected", "The candidate is told your HR team will contact them for the next steps and onboarding"],
      ],
    },
  ];
  const apply = `/apply?role=${p.id}`;
  const link = "rounded-xl border border-ink/15 bg-white px-5 py-2.5 text-sm font-semibold text-ink transition hover:border-brand-300 hover:text-brand-700";
  return (
    <>
      <div className="text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-600">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5 12 5 5 9-10" /></svg>
        </div>
        <h1 className="mt-5 text-2xl font-bold tracking-tight sm:text-3xl">All set for {p.title}</h1>
        <p className="mt-2 text-ink/60">
          {p.status === "open" ? "The job is live and candidates can apply. " : "The job is saved as a draft: publish it from the JD step when you are ready. "}
          Here is what you set up.
        </p>
      </div>

      <div className="mt-8 space-y-4">
        {rows.map((s) => (
          <section key={s.title} className="rounded-2xl border border-ink/10 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-sm font-bold uppercase tracking-wide text-brand-700">{s.title}</h2>
            <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
              {s.items.map(([k, v]) => (
                <div key={k} className="contents"><dt className="font-semibold text-ink/55">{k}</dt><dd className="text-ink/85">{v}</dd></div>
              ))}
            </dl>
          </section>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href={`/hr/positions/${p.id}/dashboard`} className="btn-sheen rounded-xl bg-ink px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600">Go to job dashboard</Link>
        <Link href={apply} target="_blank" className={link}>See it as a candidate</Link>
        <Link href={`/hr/positions/${p.id}/process`} className={link}>Edit the flow</Link>
        <Link href="/hr/positions" className={link}>All jobs</Link>
      </div>
    </>
  );
}
