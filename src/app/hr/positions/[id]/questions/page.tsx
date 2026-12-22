import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { canSee, hrScope } from "@/lib/hrAuth";
import { getPosition } from "@/lib/positions";
import { HrNav } from "../../../HrNav";
import { Stepper } from "../../Stepper";
import { BlocksEditor } from "./BlocksEditor";

export const metadata: Metadata = { title: "Interview questions — HR" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/positions" />
      <main className="mx-auto max-w-5xl px-4 py-10 pb-24 sm:px-6">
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
  return (
    <>
      <Stepper current={2} id={p.id} />
      <h1 className="mt-6 text-2xl font-bold tracking-tight sm:text-3xl">Interview questions</h1>
      <p className="mt-1 text-sm text-ink/60">For <b>{p.title}</b>. Questions are grouped in blocks. You can rename each round and add more rounds.</p>
      <BlocksEditor id={p.id} initial={p.config.blocks} defaultMin={p.config.defaultMinScore} defaultSeconds={p.config.defaultSeconds} defaultWeight={p.config.defaultWeight} level={p.config.defaultLevel} brief={p.config.questionBrief} briefHr={p.config.questionBriefHr} names={p.config.roundNames} modes={{ technical: p.config.rounds.technical.mode, hr: p.config.rounds.hr.mode }} extraInitial={p.config.extraRounds} />
    </>
  );
}
