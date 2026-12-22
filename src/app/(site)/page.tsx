import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CandidateShell } from "@/components/CandidateShell";
import { experienceText } from "@/lib/hrConfig";
import { listPositions } from "@/lib/positions";
import { OpenRoles } from "./OpenRoles";

export const metadata: Metadata = { title: "AI Recruit — your AI interview" };

// First page: only the roles HR has published. The candidate picks one; "Apply now" opens that role's form (/apply?role=...).
export default function Home() {
  return (
    <CandidateShell>
      <main className="mx-auto max-w-7xl px-4 sm:px-10">
        <Suspense fallback={<div className="mx-auto my-16 h-64 max-w-5xl animate-pulse rounded-3xl bg-white/60" />}>
          <Roles />
        </Suspense>
      </main>
    </CandidateShell>
  );
}

/** HR types salary as free text ("6-9 LPA", "40000-60000", "₹8 lakh"). Everything is shown and filtered in INR, as lakhs per annum (LPA). */
function salaryInr(raw: string | undefined, period: string | undefined): { salary?: string; salMin?: number; salMax?: number } {
  const t = (raw ?? "").trim();
  if (!t) return {};
  if (/^[A-Z]{3}\s/.test(t)) return { salary: t }; // another currency: shown as written, not in the INR filter
  const nums = (t.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => n > 0);
  if (!nums.length) return {};
  const lakhs = /lpa|lakh|lac|ctc/i.test(t);
  const monthly = !lakhs && (/month|\/\s*mo\b|monthly/i.test(t) || (period === "monthly" && !/year|annum|annual|p\.?a\b/i.test(t)));
  const toLpa = (n: number) => (lakhs ? n : monthly ? (n * 12) / 100000 : n >= 1000 ? n / 100000 : n);
  const lo = toLpa(Math.min(...nums));
  const hi = toLpa(Math.max(...nums));
  const f = (n: number) => String(Math.round(n * 10) / 10);
  return { salary: lo === hi ? `₹${f(lo)} LPA` : `₹${f(lo)}–${f(hi)} LPA`, salMin: lo, salMax: hi };
}

async function Roles() {
  await connection();
  // newest first; the same role posted twice by one company (same title) is shown once, the latest
  const seen = new Set<string>();
  const published = (await listPositions()).filter((p) => {
    const key = `${p.companyId ?? ""}|${p.title.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const roles = published.map((p) => ({
    id: p.id,
    company: p.companyName ?? undefined,
    title: p.title,
    category: p.team || "Other",
    mode: p.config.workMode,
    type: p.employmentType,
    exp: experienceText(p.experienceMin, p.experienceMax, p.config),
    summary: p.summary,
    location: p.config.location?.trim() || undefined,
    ...salaryInr(p.config.salary, p.config.salaryPeriod),
  }));
  return <OpenRoles roles={roles} />;
}
