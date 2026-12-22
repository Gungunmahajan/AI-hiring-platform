import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { hrScope } from "@/lib/hrAuth";
import { listPositions } from "@/lib/positions";

// First page after sign-in: the interview workflow of the company's latest job (a new HR with no job starts in the JD Builder).
export default function HrHome() {
  return <Suspense fallback={null}><Go /></Suspense>;
}

async function Go(): Promise<never> {
  await connection();
  const scope = await hrScope();
  const jobs = await listPositions(true, scope?.companyId);
  redirect(jobs.length ? `/hr/positions/${jobs[0].id}/flow` : "/hr/flow");
}
