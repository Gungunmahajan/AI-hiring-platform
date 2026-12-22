import { companyContactCached } from "@/lib/companySite";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CandidateShell } from "@/components/CandidateShell";
import { experienceText } from "@/lib/hrConfig";
import { listPositions } from "@/lib/positions";
import type { Role } from "../DetailsForm";
import { LaunchForm } from "../launch/LaunchForm";

export const metadata: Metadata = { title: "Apply — AI Recruit" };

// The job form: pick a role (or write your own JD) → read its job description → upload your resume → submit → success page.
export default function Apply({ searchParams }: PageProps<"/apply">) {
  return (
    <CandidateShell>
      <main className="mx-auto max-w-6xl px-4 pb-16 pt-3 sm:px-6 sm:pt-4">
        <Link href="/" className="group inline-flex items-center gap-2 rounded-full bg-white/80 px-4 py-2 text-sm font-semibold text-slate-600 shadow-sm transition hover:bg-white hover:text-brand-700">
          <svg className="transition-transform group-hover:-translate-x-0.5" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
          Back
        </Link>
        <Suspense fallback={<div className="mt-8 h-96 animate-pulse rounded-3xl bg-white/60" />}>
          <Loader searchParams={searchParams} />
        </Suspense>
      </main>
    </CandidateShell>
  );
}

async function Loader({ searchParams }: { searchParams: PageProps<"/apply">["searchParams"] }) {
  await connection();
  const q = await searchParams;
  const roleId = typeof q.role === "string" ? q.role : undefined;
  const roles: Role[] = (await listPositions()).map((p) => ({
    id: p.id,
    company: p.companyName ?? undefined,
    title: p.title,
    category: p.team || "Other",
    mode: p.config.workMode,
    type: p.employmentType,
    exp: experienceText(p.experienceMin, p.experienceMax, p.config),
    summary: p.summary,
    responsibilities: p.responsibilities,
    requirements: p.config.requirements,
    benefits: p.config.benefits,
    hrPhone: p.config.hrPhone || undefined,
    website: p.config.website || undefined,
    aboutCompany: p.config.aboutCompany || undefined,
    location: p.config.location,
    openings: p.config.openings,
    skills: p.requiredSkills,
    niceToHave: p.preferredSkills,
    techMin: p.config.rounds.technical.minutes,
    hrMin: p.config.rounds.hr.minutes,
  }));
  // Jobs written before "about the company / HR number" existed: read them from the company website for the chosen role.
  const chosen = (await listPositions()).find((p) => p.id === roleId);
  const mine = roles.find((r) => r.id === roleId);
  if (chosen && mine && chosen.config.website && (!mine.aboutCompany || !mine.hrPhone)) {
    const c = await companyContactCached(chosen.config.website, chosen.config.company || chosen.companyName || "").catch(() => null);
    if (c) { mine.aboutCompany ||= c.about || undefined; mine.hrPhone ||= c.phone || undefined; }
  }
  // there is no separate role picker any more: the form is always for one chosen role, picked on the first page
  if (!roleId || !roles.some((r) => r.id === roleId)) redirect("/");
  return <LaunchForm roles={roles} initialId={roleId} />;
}
