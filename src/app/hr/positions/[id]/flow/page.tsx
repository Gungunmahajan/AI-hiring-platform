import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { canSee, hrScope } from "@/lib/hrAuth";
import { getPosition } from "@/lib/positions";
import { HrNav } from "../../../HrNav";
import { SimpleFlow } from "./SimpleFlow";

export const metadata: Metadata = { title: "Interview flow — HR" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr" />
      <main className="mx-auto w-full overflow-x-clip px-4 py-8 pb-16 sm:px-8">
        <Suspense fallback={<p className="text-sm text-ink/50">Loading…</p>}>
          <Body params={params} />
        </Suspense>
      </main>
    </div>
  );
}

async function Body({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const scope = await hrScope();
  const p = await getPosition(id);
  if (!p || !scope || !canSee(scope, p.companyId)) notFound();
  const c = p.config;
  const t = c.rounds.technical;
  const h = c.rounds.hr;
  return (
    <>
      <header className="relative mx-auto mt-5 flex max-w-[1700px] flex-col items-center gap-3 px-2 lg:min-h-[52px] lg:justify-center">
        <h1 className="text-center text-4xl font-extrabold tracking-tight sm:text-5xl">Interview flow</h1>
      </header>
      <div className="mt-2">
        <SimpleFlow
          data={{
            title: p.title,
            cutoff: c.screening.cutoff10,
            reviewFrom: c.screening.reviewFrom10,
            weights: c.screening.weights,
            language: c.interviewLanguage,
            r1: { name: c.roundNames.technical, minutes: t.minutes, questions: t.questions, pass: t.passMark, mode: t.mode, book: t.bookWithinDays, next: t.nextRound, nextDelay: t.nextDelayDays },
            r2: { on: h.enabled !== false, name: c.roundNames.hr, minutes: h.minutes, questions: h.questions, pass: h.passMark, mode: h.mode, book: h.bookWithinDays, result: h.resultDelayDays },
            extra: c.extraRounds.map((e) => ({ name: e.name, minutes: e.minutes, questions: e.questions, pass: e.passMark, mode: e.mode, inviteDays: e.inviteDays })),
            settingsHref: `/hr/positions/${p.id}/process`,
            nextHref: `/hr/positions/${p.id}/done`,
            dashboardHref: `/hr/positions/${p.id}/dashboard`,
            baseHref: `/hr/positions/${p.id}`,
          }}
        />
      </div>
    </>
  );
}
