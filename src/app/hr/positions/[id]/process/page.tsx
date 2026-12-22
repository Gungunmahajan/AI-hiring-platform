import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { canSee, hrScope } from "@/lib/hrAuth";
import { getPosition } from "@/lib/positions";
import { HrNav } from "../../../HrNav";
import { Stepper } from "../../Stepper";
import { PositionForm } from "../../PositionForm";

export const metadata: Metadata = { title: "Interview process settings — HR" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/positions" />
      <main className="mx-auto w-full px-4 py-8 pb-16 sm:px-8">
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
      <Stepper current={3} id={p.id} />
      <h1 className="mt-6 text-2xl font-bold tracking-tight sm:text-3xl">Interview process settings</h1>
      <p className="mt-1 text-sm text-ink/60">The rounds for <b>{p.title}</b>, in order: 1. Skill Showcase, 2. Discovery Call. Set each one below, then save. Next you see how it all runs as a workflow.</p>
      <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3.5 py-1.5 text-xs font-medium text-brand-700 ring-1 ring-brand-200">New jobs start with your default settings. <Link href="/hr/defaults" className="font-bold underline">Change defaults</Link></p>

      <div className="mt-8"><PositionForm position={p} mode="flow" /></div>
    </>
  );
}
