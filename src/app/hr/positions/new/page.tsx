import type { Metadata } from "next";
import { Suspense } from "react";
import { HrNav } from "../../HrNav";
import { JdBuilder } from "./JdBuilder";
import { Stepper } from "../Stepper";
import { BuilderHero } from "../BuilderHero";

export const metadata: Metadata = { title: "New position — HR" };

export default function Page() {
  return (
    <div className="hr-page min-h-screen overflow-x-clip text-ink">
      <HrNav active="/hr/positions" />
      <main className="mx-auto max-w-5xl px-4 py-10 pb-24 sm:px-6">
        <div className="mx-auto max-w-4xl"><Stepper current={0} /></div>
        <BuilderHero eyebrow="New position" title="JD Builder" sub="Tell us about your company and the role. The AI turns it into a job post you can publish." />
        <Suspense fallback={<p className="mt-8 text-sm text-ink/45">Loading…</p>}>
          <JdBuilder />
        </Suspense>
      </main>
    </div>
  );
}
