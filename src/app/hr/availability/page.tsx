import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { hrScope } from "@/lib/hrAuth";
import { getDefaults } from "@/lib/hrDefaults";
import { jobs } from "@/lib/jobs";
import { HrNav } from "../HrNav";
import { AvailabilityDashboard } from "./AvailabilityDashboard";

export const metadata: Metadata = { title: "Interview availability — HR", description: "Manage when candidates can book an AI interview." };

export default function AvailabilityPage() {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/availability" />
      <main className="mx-auto max-w-5xl px-5 py-8 pb-16">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Interview availability</h1>
        <p className="mt-1 text-sm text-ink/60">Set your days, hours and time zone. Candidates book from these slots and see them in their own time zone, so HR in any country can use it.</p>
        <Suspense fallback={<p className="mt-8 text-sm text-ink/45">Loading…</p>}>
          <Body />
        </Suspense>
      </main>
    </div>
  );
}

async function Body() {
  await connection();
  const d = await getDefaults((await hrScope())?.companyId ?? null);
  return <AvailabilityDashboard jobs={jobs.map((j) => ({ id: j.id, title: j.title }))} defaultZone={d.timezone} defaultDuration={[15, 30, 45, 60].includes(d.slotMinutes) ? d.slotMinutes : 30} />;
}
