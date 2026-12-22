import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { hrScope } from "@/lib/hrAuth";
import { getDefaults } from "@/lib/hrDefaults";
import { HrNav } from "../HrNav";
import { DefaultsForm } from "./DefaultsForm";

export const metadata: Metadata = { title: "Default settings — HR" };

export default function Page() {
  return (
    <div className="hr-page min-h-screen text-ink">
      <HrNav active="/hr/defaults" />
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Default settings</h1>
        <p className="mt-1 text-sm text-ink/60">Set the criteria once. Every new job starts with these, and you can still change them for a single job.</p>
        <Suspense fallback={<p className="mt-8 text-sm text-ink/45">Loading…</p>}>
          <Body />
        </Suspense>
      </main>
    </div>
  );
}

async function Body() {
  await connection();
  const scope = await hrScope();
  if (!scope) redirect("/hr/login");
  return <DefaultsForm d={await getDefaults(scope.companyId)} />;
}
