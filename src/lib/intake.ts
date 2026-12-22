// Server-only. The one place where an application from ANY job form is accepted:
//   job description + candidate + resume  →  resume screened against that JD  →  application stored  →  signed reference.
// Candidates whose resume does not match the JD are rejected right here and never get a scheduling link.
import { createHash } from "node:crypto";
import { getJob, jobs as openJobs, type Job } from "./jobs";
import { jobPayload } from "./jobStore";
import { InterviewServiceError, serviceFetch, serviceMessage } from "./interviewService";
import { extractResumeText, RESUME_MAX_BYTES } from "./resumeText";
import { screenResume, skillsInText, type Decision } from "./screening";
import { signApplicationRef } from "./applicationRef";
import { DEFAULT_CONFIG, salaryText, toServiceConfig, type HrConfig } from "./hrConfig";
import { matchResume, type Band, type MatchResult } from "./matcher";
import { bestMatch, listPositions, type Position } from "./positions";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPLOYMENT = ["Full-time", "Part-time", "Contract", "Internship"] as const;

export type IntakeInput = {
  /** Apply to one of the platform's own positions: its stored job description is used (no JD needs to be sent). */
  seedJobId?: string;
  /** Position typed by the candidate. Matched to one of our positions when possible, otherwise screened on the skills in its name. */
  position?: string;
  job: {
    id?: string;
    title?: string;
    company?: string;
    location?: string;
    employmentType?: string;
    description?: string;
    responsibilities?: string[];
    requiredSkills?: string[];
    preferredSkills?: string[];
    experienceMin?: number;
    experienceMax?: number;
  };
  candidate: { name?: string; email?: string; phone?: string };
  /** The resume: a file, or already-extracted text. One of them is required (screening needs it). */
  resumeFile?: File | null;
  resumeText?: string;
};

export type IntakeResult =
  | {
      ok: true;
      ref: string;
      decision: Decision;
      score: number | null;
      score10: number | null;
      band: Band;
      /** every applicant can schedule; decision/score are for the hiring team */
      eligible: boolean;
      message: string;
      reasons: string[];
    }
  | { ok: false; status: 400 | 422 | 502 | 503; error: string };

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]+/g, " ").trim().split(" ").filter((w) => w && w !== "and");

/** "ai engineer", "Python developer", "UI/UX designer" → the matching open position, if any. */
export function matchPosition(typed: string): Job | undefined {
  const t = words(typed);
  if (!t.length) return undefined;
  let best: { job: Job; hit: number } | undefined;
  for (const job of openJobs) {
    const w = words(job.title);
    const hit = t.filter((x) => w.includes(x)).length;
    // every typed word is in the title, or every title word was typed
    if ((hit === t.length || hit === w.length) && (!best || hit > best.hit)) best = { job, hit };
  }
  return best?.job;
}

const strList = (v: unknown, max = 40) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, max) : []);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Stable id: the same job posted again maps to the same record. Prefixed so it can never clash with a starter job. */
function jobId(j: IntakeInput["job"], title: string): string {
  const own = slug(String(j.id ?? "")).slice(0, 40);
  if (own) return `x-${own}`;
  const h = createHash("sha256").update(`${j.company ?? ""}|${title}|${j.description ?? ""}`).digest("hex").slice(0, 8);
  return `x-${slug(title).slice(0, 40)}-${h}`;
}

export function messageFor(decision: Decision): string {
  if (decision === "proceed") return "Congratulations! Your profile matches this role. Schedule your AI interview.";
  if (decision === "hr_review") return "Your application is under HR review. We will email you if you are shortlisted for the interview.";
  return "Thank you for applying. Your profile does not match this role closely enough right now. We'll keep your resume for future openings.";
}

/** An HR position as the Job shape the rest of the app uses. */
function positionJob(p: Position): Job {
  const type = EMPLOYMENT.find((t) => t === p.employmentType);
  return {
    id: p.id, title: p.title, team: p.team, location: "", mode: p.config.workMode, employmentType: type,
    experience: { min: p.experienceMin, max: p.experienceMax }, salary: salaryText(p.config), requiredSkills: p.requiredSkills,
    preferredSkills: p.preferredSkills, summary: p.summary, responsibilities: p.responsibilities, postedDaysAgo: 0,
  };
}

export async function createIntakeApplication(input: IntakeInput): Promise<IntakeResult> {
  const j = input.job ?? {};
  const typed = String(input.position ?? "").trim().slice(0, 160);
  // 1) a position HR created (with HR input), 2) a built-in starter job, 3) the typed title on its own
  const hrPos: Position | null = typed && !input.seedJobId ? bestMatch(typed, await listPositions()) : null;
  const seed: Job | undefined = hrPos ? positionJob(hrPos) : input.seedJobId ? getJob(input.seedJobId) : typed ? matchPosition(typed) : undefined;
  const cfg: HrConfig = hrPos?.config ?? DEFAULT_CONFIG;
  if (input.seedJobId && !seed) return { ok: false, status: 400, error: "Please choose the position you are applying for." };
  const title = seed ? seed.title : typed || String(j.title ?? "").trim().slice(0, 160);
  const description = seed ? seed.summary : String(j.description ?? "").trim().slice(0, 5000);
  const name = String(input.candidate?.name ?? "").trim().slice(0, 80);
  const email = String(input.candidate?.email ?? "").trim().toLowerCase().slice(0, 120);
  const phone = String(input.candidate?.phone ?? "").trim().slice(0, 32);
  if (title.length < 2) return { ok: false, status: 400, error: "job.title is required." };
  if (!seed && !typed && description.length < 20 && strList(j.requiredSkills).length === 0) return { ok: false, status: 400, error: "job.description (or job.requiredSkills) is required so the resume can be matched to the role." };
  if (name.length < 2) return { ok: false, status: 400, error: "candidate.name is required." };
  if (!EMAIL.test(email)) return { ok: false, status: 400, error: "candidate.email must be a valid email." };

  // Resume text (and the original file, when there is one).
  let text = String(input.resumeText ?? "");
  let filename = "resume.txt";
  let content = Buffer.from(text);
  const file = input.resumeFile;
  if (file && file.size > 0) {
    if (file.size > RESUME_MAX_BYTES) return { ok: false, status: 400, error: "The resume is larger than 5 MB." };
    try {
      text = await extractResumeText(file);
    } catch (e) {
      return { ok: false, status: 400, error: e instanceof Error ? e.message : "We couldn't read this resume." };
    }
    filename = file.name;
    content = Buffer.from(await file.arrayBuffer());
  }
  if (!text.trim()) return { ok: false, status: 400, error: "A resume is required (resume file or resumeText)." };
  if (text.trim().length < 40) return { ok: false, status: 422, error: "We couldn't read enough text from this resume. Please send a text-based PDF or DOCX." };

  // The job as a screening target. Skills come from the form, or are found in the JD text.
  const requiredSkills = seed ? seed.requiredSkills : strList(j.requiredSkills).length ? strList(j.requiredSkills) : skillsInText(`${title} ${description}`);
  const type = EMPLOYMENT.find((t) => t.toLowerCase() === String(j.employmentType ?? "").toLowerCase());
  const min = Number.isFinite(j.experienceMin) ? Math.max(0, Number(j.experienceMin)) : 0;
  const job: Job = seed ?? {
    id: jobId(j, title),
    title,
    team: "",
    location: "",
    mode: "On-site",
    employmentType: type,
    experience: { min, max: Number.isFinite(j.experienceMax) ? Math.max(min, Number(j.experienceMax)) : Math.max(min, 5) },
    salary: "",
    requiredSkills,
    preferredSkills: strList(j.preferredSkills),
    summary: description,
    responsibilities: strList(j.responsibilities, 20),
    postedDaysAgo: 0,
  };

  let decision: Decision;
  let score: number | null;
  let reasons: string[];
  let match: MatchResult | null = null;
  if (requiredSkills.length === 0) {
    // Nothing in the JD to match against: never auto-proceed, a human decides.
    decision = "hr_review";
    score = null;
    reasons = ["The job description lists no recognisable skills, so the resume could not be matched automatically."];
  } else {
    match = matchResume(text, { summary: job.summary, responsibilities: job.responsibilities, requiredSkills: job.requiredSkills, preferredSkills: job.preferredSkills, experienceMin: 0, experienceMax: 3 }, cfg);
    decision = match.band === "shortlisted" ? "proceed" : match.band === "review" ? "hr_review" : "not_matched";
    score = Math.round(match.score100);
    reasons = match.reasons;
    void screenResume; // older matcher kept for the /api/screen preview
  }
  const band: Band = match?.band ?? "review";
  const result = match ? { ...match } : { band, shortlisted: false, reasons };

  try {
    const r = await serviceFetch<{ id: string }>("POST", "/api/applications", {
      job: hrPos ? { ...jobPayload(job), config: toServiceConfig(hrPos.config) } : jobPayload(job),
      name,
      email,
      phone: phone || null,
      score,
      decision: decision === "hr_review" ? "review" : decision,
      resume: { filename, content_base64: content.toString("base64"), text },
      score10: match?.score10 ?? null,
      result,
    }, 45_000);
    if (!r.ok) {
      const status = r.status === 422 ? 400 : r.status >= 500 ? 502 : 400;
      return { ok: false, status, error: serviceMessage(r.data, "Couldn't save the application.") };
    }
    return { ok: true, ref: signApplicationRef(r.data.id), decision, score, score10: match?.score10 ?? null, band, eligible: band === "shortlisted", message: messageFor(decision), reasons };
  } catch (e) {
    if (e instanceof InterviewServiceError) return { ok: false, status: 503, error: "The interview service is not available. Please try again shortly." };
    throw e;
  }
}
