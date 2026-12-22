// Server-only: positions HR created on /hr/positions. Stored in the interview service DB (jobs + job_descriptions,
// with the HR input in jobs.config). The candidate apply form matches the typed position against these.
import { serviceFetch } from "./interviewService";
import { normalizeConfig, type HrConfig } from "./hrConfig";
import type { StoredJob } from "./jobStore";

export type Position = {
  id: string;
  title: string;
  team: string;
  employmentType: string;
  summary: string;
  responsibilities: string[];
  requiredSkills: string[];
  preferredSkills: string[];
  experienceMin: number;
  experienceMax: number;
  status: "open" | "closed";
  config: HrConfig;
  companyId: string | null;
  companyName: string | null;
};

type Stored = StoredJob & { status?: string; config?: unknown; company_id?: string | null; company_name?: string | null };

export function toPosition(s: Stored): Position {
  return {
    id: s.id,
    title: s.title,
    team: s.team ?? "",
    employmentType: s.employment_type ?? "Full-time",
    summary: s.summary ?? "",
    responsibilities: s.responsibilities ?? [],
    requiredSkills: s.required_skills ?? [],
    preferredSkills: s.preferred_skills ?? [],
    experienceMin: s.experience_min ?? 0,
    experienceMax: s.experience_max ?? Math.max(s.experience_min ?? 0, 5),
    status: s.status === "closed" ? "closed" : "open",
    config: normalizeConfig(s.config),
    companyId: s.company_id ?? null,
    companyName: s.company_name ?? null,
  };
}

export async function listPositions(all = false, companyId?: string | null): Promise<Position[]> {
  try {
    const qs = [all ? "all=true" : "", companyId ? `company_id=${encodeURIComponent(companyId)}` : ""].filter(Boolean).join("&");
    const r = await serviceFetch<Stored[]>("GET", `/api/jobs${qs ? `?${qs}` : ""}`);
    return r.ok && Array.isArray(r.data) ? r.data.map(toPosition) : [];
  } catch {
    return [];
  }
}

export async function getPosition(id: string): Promise<Position | null> {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) return null;
  try {
    const r = await serviceFetch<Stored>("GET", `/api/jobs/${id}`);
    return r.ok && r.data.config ? toPosition(r.data) : null;
  } catch {
    return null;
  }
}

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 1);

/** The open position whose title best matches what the candidate typed (word overlap), or null. */
export function bestMatch(typed: string, positions: Position[]): Position | null {
  const t = new Set(words(typed));
  if (!t.size) return null;
  let best: Position | null = null;
  let bestScore = 0;
  for (const p of positions) {
    const pw = words(p.title);
    const hit = pw.filter((w) => t.has(w)).length;
    const score = hit / Math.max(pw.length, t.size);
    if (score > bestScore) [best, bestScore] = [p, score];
  }
  return bestScore >= 0.5 ? best : null;
}

export const slugify = (title: string) =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 56) || "position";
