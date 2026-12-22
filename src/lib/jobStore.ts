// Server-only: finds a job by id. The built-in starter jobs come first; any other job (one that came in through the
// intake API from an outside job form) is read from the interview service, which stores it with its JD.
import { getJob, type Job } from "./jobs";
import { serviceFetch } from "./interviewService";

export type StoredJob = {
  id: string;
  title: string;
  team: string | null;
  employment_type: string | null;
  summary: string;
  responsibilities: string[];
  required_skills: string[];
  preferred_skills: string[];
  experience_min: number | null;
  experience_max: number | null;
  config?: { extraRounds?: { name?: string }[] } | null; // HR settings (only the part the candidate pages read)
};

const EMPLOYMENT = ["Full-time", "Part-time", "Contract", "Internship"] as const;

export function toJob(s: StoredJob): Job {
  const type = EMPLOYMENT.find((t) => t.toLowerCase() === (s.employment_type ?? "").toLowerCase());
  return {
    id: s.id,
    title: s.title,
    team: s.team ?? "",
    location: "",
    mode: "On-site",
    employmentType: type,
    experience: { min: s.experience_min ?? 0, max: s.experience_max ?? Math.max(s.experience_min ?? 0, 5) },
    salary: "",
    requiredSkills: s.required_skills,
    preferredSkills: s.preferred_skills,
    summary: s.summary,
    responsibilities: s.responsibilities,
    postedDaysAgo: 0,
  };
}

export async function resolveJob(id: string): Promise<Job | undefined> {
  const seed = getJob(id);
  if (seed) return seed;
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) return undefined;
  try {
    const r = await serviceFetch<StoredJob>("GET", `/api/jobs/${id}`);
    return r.ok ? toJob(r.data) : undefined;
  } catch {
    return undefined;
  }
}

export const COMPANY = process.env.NEXT_PUBLIC_COMPANY_NAME || "LLM Decode Technologies";

/** The job as the interview service stores it (also what the booking/application calls send along). */
export function jobPayload(job: Job) {
  return {
    id: job.id,
    title: job.title,
    team: job.team || null,
    employment_type: job.employmentType ?? null,
    summary: job.summary,
    responsibilities: job.responsibilities,
    required_skills: job.requiredSkills,
    preferred_skills: job.preferredSkills,
    experience_min: job.experience.min,
    experience_max: job.experience.max,
  };
}
