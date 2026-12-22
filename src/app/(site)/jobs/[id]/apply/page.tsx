import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getJob, jobs } from "@/lib/jobs";
import { ApplyFlow } from "./ApplyFlow";
import { IconBriefcase, IconPin, IconWallet } from "@/components/Icons";

export function generateStaticParams() {
  return jobs.map((j) => ({ id: j.id }));
}

export async function generateMetadata({ params }: PageProps<"/jobs/[id]/apply">): Promise<Metadata> {
  const { id } = await params;
  const job = getJob(id);
  return { title: job ? `Apply for ${job.title} — AI Recruit` : "Apply — AI Recruit" };
}

export default function ApplyPage({ params }: PageProps<"/jobs/[id]/apply">) {
  return (
    <Suspense fallback={<ApplySkeleton />}>
      <ApplyContent params={params} />
    </Suspense>
  );
}

function ApplySkeleton() {
  return (
    <div>
      <div className="h-48" />
      <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="card h-96 animate-pulse" />
      </div>
    </div>
  );
}

async function ApplyContent({ params }: { params: PageProps<"/jobs/[id]/apply">["params"] }) {
  const { id } = await params;
  const job = getJob(id);
  if (!job) notFound();

  return (
    <div>
      <div className="dot-bg pb-10 pt-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Link href="/jobs" className="text-sm font-medium text-ink/55 hover:text-ink">← All jobs</Link>
          <h1 className="mt-3 font-display text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Apply for <span className="font-serif font-normal italic text-brand-600">{job.title}</span></h1>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink/60">
            <span className="flex items-center gap-1.5"><IconBriefcase width={15} height={15} />{job.team}</span>
            <span className="flex items-center gap-1.5"><IconWallet width={15} height={15} />{job.salary}</span>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 pb-20 sm:px-6 lg:grid-cols-[1fr_320px]">
        <ApplyFlow job={job} />

        <aside className="card h-fit p-6">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-600">About the role</p>
          <p className="mt-2 text-sm leading-relaxed text-ink/65">{job.summary}</p>
          <p className="mt-5 text-sm font-semibold">Required skills</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {job.requiredSkills.map((s) => (
              <span key={s} className="rounded-full bg-paper px-3 py-1 text-xs font-semibold text-ink">{s}</span>
            ))}
          </div>
          <p className="mt-4 text-sm font-semibold">Nice to have</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {job.preferredSkills.map((s) => (
              <span key={s} className="rounded-full border border-line px-3 py-1 text-xs text-ink/55">{s}</span>
            ))}
          </div>
          <p className="mt-4 text-sm font-semibold">You&apos;ll</p>
          <ul className="mt-2 space-y-1.5 text-sm text-ink/65">
            {job.responsibilities.map((r) => <li key={r}>• {r}</li>)}
          </ul>
          <p className="mt-5 rounded-xl bg-lime/60 p-3 text-xs leading-relaxed text-ink/80">
            Your resume is matched only on job-related skills and experience. Borderline results are always reviewed by our HR team.
          </p>
        </aside>
      </div>
    </div>
  );
}
