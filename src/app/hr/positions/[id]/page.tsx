import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { canSee, hrScope } from "@/lib/hrAuth";
import { getPosition } from "@/lib/positions";
import { Stepper } from "../Stepper";
import { HrNav } from "../../HrNav";
import { PositionForm } from "../PositionForm";

export const metadata: Metadata = { title: "Edit position — HR" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/positions" />
      <main className="mx-auto max-w-5xl px-4 py-10 pb-24 sm:px-6">
        <Suspense fallback={<p className="text-sm text-ink/50">Loading…</p>}>
          <Edit params={params} />
        </Suspense>
      </main>
    </div>
  );
}

async function Edit({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const scope = await hrScope();
  const p = await getPosition(id);
  if (!p || !scope || !canSee(scope, p.companyId)) notFound();
  return (
    <>
      <Stepper current={1} id={p.id} />
      <h1 className="mt-6 text-2xl font-bold tracking-tight sm:text-3xl">Review the JD</h1>
      <p className="mt-1 text-sm text-ink/60">
        <b>{p.title}</b> · {p.status === "open" ? <span className="font-semibold text-emerald-700">Published</span> : <span className="font-semibold text-amber-700">Draft, not visible to candidates yet</span>}
        . The AI wrote this from the job details. Edit anything, then publish.
      </p>
      <PositionForm position={p} mode="jd" />
    </>
  );
}
