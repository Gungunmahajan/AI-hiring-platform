import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { canSee, hrScope } from "@/lib/hrAuth";
import { getPosition } from "@/lib/positions";
import { HrNav } from "../../../HrNav";
import { PositionForm } from "../../PositionForm";
import { Stepper } from "../../Stepper";
import { BuilderHero } from "../../BuilderHero";

export const metadata: Metadata = { title: "JD Builder — HR" };

// Editing a job starts here, at step 1 (the job details), then goes on to the JD, the questions and the flow.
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
      <div className="mx-auto flex max-w-4xl justify-end"><Link href="/hr/positions/new" className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-600">+ New job</Link></div>
      <div className="mx-auto mt-2 max-w-4xl"><Stepper current={0} id={p.id} /></div>
      <BuilderHero eyebrow="Edit position" title="JD Builder" sub="Change the company or job details, then continue to the JD." />
      <PositionForm position={p} mode="builder" />
    </>
  );
}
