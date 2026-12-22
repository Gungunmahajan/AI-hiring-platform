// Server-only. One row per applicant for the HR dashboard: resume score /10 (vs JD + HR cutoff), Round 1 (technical)
// and Round 2 (HR) AI interview scores, stage and HR's final decision. Data comes from the interview service DB
// (applications, interview_bookings) joined with the AI interview reports (data/interviews.json).
import { serviceFetch } from "./interviewService";
import { listInterviews } from "./interviewStore";
import type { InterviewReport, InterviewStatus } from "./interviewTypes";
import type { Round } from "./hrConfig";

export type Verdict = "passed" | "rejected" | "review" | "pending";

export type RoundRow = {
  interviewId: string;
  slot: string;
  status: InterviewStatus | string;
  score10: number | null;
  report: InterviewReport | null;
  warnings: number;
} | null;

export type Applicant = {
  id: string;
  submittedAt: string;
  name: string;
  email: string;
  phone: string | null;
  resumeFile: string | null;
  hasResume: boolean;
  jobId: string;
  jobTitle: string;
  score10: number | null;
  band: "shortlisted" | "review" | "rejected" | null;
  reasons: string[];
  stage: string;
  rounds: Record<Round, RoundRow>;
  finalDecision: "selected" | "rejected" | null;
  verdict: Verdict;
  reason: string; // one line saying why
  canShortlist: boolean;
  canInvite: boolean;
};

type SBooking = { interview_id: string; starts_at: string; interview_status?: string } | null;
type ServiceApp = {
  id: string;
  submitted_at: string;
  candidate: { name: string; email: string; phone: string | null; resume_filename: string | null; has_resume?: boolean };
  job: { id: string; title: string };
  score10?: number | null;
  result?: { band?: Applicant["band"]; reasons?: string[]; shortlisted?: boolean } | null;
  stage?: string;
  round_scores?: Partial<Record<Round, number>>;
  final_decision?: string | null;
  rounds?: Record<Round, SBooking>;
};

function decide(a: Omit<Applicant, "verdict" | "reason" | "canShortlist" | "canInvite">): { verdict: Verdict; reason: string } {
  if (a.finalDecision === "selected") return { verdict: "passed", reason: "Selected by HR" };
  if (a.finalDecision === "rejected") return { verdict: "rejected", reason: "Rejected by HR" };
  const t = a.rounds.technical;
  const h = a.rounds.hr;
  if (h?.score10 != null) return { verdict: "review", reason: `Both rounds done (Technical ${t?.score10 ?? "—"}/10, HR ${h.score10}/10) — make the final decision` };
  if (h) return { verdict: "pending", reason: "Discovery Call scheduled" };
  const xs = /^r(\d+)_(invited|booked|done)$/.exec(a.stage);
  if (xs && Number(xs[1]) >= 3) {
    const n = Number(xs[1]);
    if (xs[2] === "done") return { verdict: "review", reason: `Round ${n} done — make the final decision` };
    return { verdict: "pending", reason: xs[2] === "invited" ? `Invited to Round ${n}, not booked yet` : `Round ${n} scheduled` };
  }
  if (a.stage === "r2_invited") return { verdict: "pending", reason: "Invited to Discovery Call, not booked yet" };
  if (t?.status === "terminated") return { verdict: "rejected", reason: "Skill Showcase was stopped" };
  if (t?.score10 != null) return { verdict: "review", reason: `Skill Showcase ${t.score10}/10 — invite to Discovery Call or reject` };
  if (t) return { verdict: "pending", reason: "Skill Showcase scheduled" };
  if (a.band === "shortlisted") return { verdict: "pending", reason: "Shortlisted — Skill Showcase not booked yet" };
  if (a.band === "review") return { verdict: "review", reason: "Resume in the HR review band" };
  if (a.band === "rejected") return { verdict: "rejected", reason: "Resume below the cutoff" };
  return { verdict: "review", reason: "Resume could not be scored automatically" };
}

export async function loadApplicants(companyId?: string | null): Promise<{ ok: true; rows: Applicant[] } | { ok: false; error: string }> {
  let apps: ServiceApp[];
  try {
    const r = await serviceFetch<ServiceApp[]>("GET", `/api/applications?limit=500${companyId ? `&company_id=${encodeURIComponent(companyId)}` : ""}`);
    if (!r.ok) return { ok: false, error: "The interview service could not return the applicants." };
    apps = r.data;
  } catch {
    return { ok: false, error: "The interview service is not running, so applicants can't be loaded." };
  }
  const interviews = new Map((await listInterviews()).map((i) => [i.id, i]));
  const round = (b: SBooking, saved: number | undefined): RoundRow => {
    if (!b) return null;
    const iv = interviews.get(b.interview_id);
    const fromReport = iv?.report ? Math.round(iv.report.overall) / 10 : null;
    return { interviewId: b.interview_id, slot: b.starts_at, status: iv?.status ?? b.interview_status ?? "scheduled", score10: saved ?? fromReport, report: iv?.report ?? null, warnings: iv?.warnings ?? 0 };
  };
  const rows = apps.map((a): Applicant => {
    const base: Omit<Applicant, "verdict" | "reason" | "canShortlist" | "canInvite"> = {
      id: a.id,
      submittedAt: a.submitted_at,
      name: a.candidate.name,
      email: a.candidate.email,
      phone: a.candidate.phone,
      resumeFile: a.candidate.resume_filename,
      hasResume: Boolean(a.candidate.has_resume),
      jobId: a.job.id,
      jobTitle: a.job.title,
      score10: a.score10 ?? null,
      band: a.result?.band ?? null,
      reasons: a.result?.reasons ?? [],
      stage: a.stage ?? "screened",
      rounds: { technical: round(a.rounds?.technical ?? null, a.round_scores?.technical), hr: round(a.rounds?.hr ?? null, a.round_scores?.hr) },
      finalDecision: a.final_decision === "selected" || a.final_decision === "rejected" ? a.final_decision : null,
    };
    return {
      ...base,
      ...decide(base),
      canShortlist: !base.finalDecision && base.stage === "screened" && base.band !== "shortlisted",
      canInvite: !base.finalDecision && base.stage === "r1_done",
    };
  });
  return { ok: true, rows };
}
