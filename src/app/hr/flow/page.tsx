import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { hrScope } from "@/lib/hrAuth";
import { normalizeConfig } from "@/lib/hrConfig";
import { listPositions } from "@/lib/positions";
import { HrNav } from "../HrNav";
import { FlowStory } from "../positions/[id]/flow/FlowStory";

export const metadata: Metadata = { title: "Interview flow — HR" };

// The workflow for an HR who has no job yet: the standard flow, and the JD tile starts the first job.
export default function Page() {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr" />
      <main className="mx-auto w-full overflow-x-clip px-4 py-8 pb-16 sm:px-8">
        <Suspense fallback={<p className="text-sm text-ink/50">Loading…</p>}><Body /></Suspense>
      </main>
    </div>
  );
}

async function Body() {
  await connection();
  const scope = await hrScope();
  if (!scope) redirect("/hr/login?next=/hr");
  if ((await listPositions(true, scope.companyId)).length) redirect("/hr");
  const c = normalizeConfig({});
  const t = c.rounds.technical, h = c.rounds.hr;
  return (
    <>
      <header className="mx-auto mt-5 flex max-w-[1700px] flex-col items-center gap-3 px-2 lg:min-h-[52px] lg:justify-center">
        <h1 className="text-center text-4xl font-extrabold tracking-tight sm:text-5xl">Interview flow</h1>
      </header>
      <div className="mt-2">
        <FlowStory data={{
          title: "", cutoff: c.screening.cutoff10, reviewFrom: c.screening.reviewFrom10, weights: c.screening.weights, language: c.interviewLanguage,
          r1: { name: c.roundNames.technical, minutes: t.minutes, questions: t.questions, pass: t.passMark, mode: t.mode, book: t.bookWithinDays, next: t.nextRound, nextDelay: t.nextDelayDays },
          r2: { on: h.enabled !== false, name: c.roundNames.hr, minutes: h.minutes, questions: h.questions, pass: h.passMark, mode: h.mode, book: h.bookWithinDays, result: h.resultDelayDays },
          extra: [], preview: true, settingsHref: "/hr/positions/new", nextHref: "/hr/positions/new", dashboardHref: "/hr/positions/new", baseHref: "/hr/positions/new",
        }} />
      </div>
    </>
  );
}
