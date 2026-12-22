// Server-only: loads the stored application behind a signed reference and joins it with the job's public details.
import { type StoredJob } from "./jobStore";
import { InterviewServiceError, serviceFetch } from "./interviewService";
import { verifyApplicationRef } from "./applicationRef";
import { roundLabel, type AnyRound } from "./hrConfig";
import type { MatchResult } from "./matcher";

type StoredBooking = { interview_id: string; starts_at: string; ends_at: string; duration_minutes: number; timezone: string; round?: string; interview_status?: string; rescheduled_count?: number };
export type BookingView = { interviewId: string; startsAt: string; endsAt: string; durationMin: number; timezone: string; status: string; rescheduledCount: number };
const toBooking = (b: StoredBooking | null | undefined): BookingView | null =>
  b ? { interviewId: b.interview_id, startsAt: b.starts_at, endsAt: b.ends_at, durationMin: b.duration_minutes, timezone: b.timezone, status: b.interview_status ?? "scheduled", rescheduledCount: b.rescheduled_count ?? 0 } : null;

export type ApplicationView = {
  job: { id: string; title: string; employmentType: string | null; summary: string; responsibilities: string[]; requiredSkills: string[] };
  submittedAt: string;
  screening: { score: number | null; decision: string | null };
  eligible: boolean; // can book the round below (resume >= HR cutoff for round 1; invited for round 2)
  booking: BookingView | null; // the booking for `round`
  round: AnyRound; // the round the schedule page is for
  roundLabel: string; // "Round 3 · <name HR typed>"
  candidate: { name: string; email: string };
  score10: number | null;
  result: Partial<MatchResult> & { band?: string; shortlisted?: boolean; reasons?: string[] };
  stage: string;
  rounds: Record<string, BookingView | null>; // technical, hr and extra rounds (x1, x2 ...)
  roundScores: Record<string, number | undefined>;
  finalDecision: string | null;
};

type Stored = {
  id: string;
  job_id: string;
  job: StoredJob | null;
  submitted_at: string;
  screening_score: number | null;
  screening_decision: string | null;
  booking: StoredBooking | null;
  candidate?: { name: string; email: string };
  score10?: number | null;
  result?: ApplicationView["result"] | null;
  stage?: string;
  rounds?: Record<string, StoredBooking | null>;
  round_scores?: Record<string, number | undefined>;
  final_decision?: string | null;
};

export type LoadResult =
  | { ok: true; id: string; view: ApplicationView }
  | { ok: false; status: 400 | 404 | 503; error: string };

export async function loadApplication(ref: string): Promise<LoadResult> {
  let id: string | null;
  try {
    id = verifyApplicationRef(ref);
  } catch {
    return { ok: false, status: 503, error: "Scheduling is not configured on this server." };
  }
  if (!id) return { ok: false, status: 400, error: "This scheduling link is invalid or has expired. Please open it again from your application." };
  try {
    const r = await serviceFetch<Stored>("GET", `/api/applications/${id}`);
    if (r.status === 404) return { ok: false, status: 404, error: "We couldn't find this application." };
    if (!r.ok) return { ok: false, status: 503, error: "Scheduling is temporarily unavailable. Please try again in a few minutes." };
    const a = r.data;
    const job = a.job;
    if (!job) return { ok: false, status: 404, error: "This job is no longer open." };
    return {
      ok: true,
      id,
      view: {
        job: {
          id: job.id,
          title: job.title,
          employmentType: job.employment_type || null,
          summary: job.summary,
          responsibilities: job.responsibilities,
          requiredSkills: job.required_skills,
        },
        submittedAt: a.submitted_at,
        screening: { score: a.screening_score, decision: a.screening_decision },
        ...roundState(a),
        candidate: a.candidate ?? { name: "", email: "" },
        score10: a.score10 ?? null,
        result: a.result ?? {},
        stage: a.stage ?? "screened",
        rounds: Object.fromEntries(["technical", "hr", ...Object.keys(a.rounds ?? {})].map((k) => [k, toBooking(a.rounds?.[k])])),
        roundScores: a.round_scores ?? {},
        finalDecision: a.final_decision ?? null,
      },
    };
  } catch (e) {
    if (e instanceof InterviewServiceError) return { ok: false, status: 503, error: "Scheduling is temporarily unavailable. Please try again in a few minutes." };
    throw e;
  }
}

/** Which round the candidate is at, whether they may book it, and that round's booking. */
function roundState(a: Stored): { round: AnyRound; roundLabel: string; eligible: boolean; booking: BookingView | null } {
  const stage = a.stage ?? "screened";
  const n = Number(/^r(\d+)_/.exec(stage)?.[1] ?? 1); // r3_invited -> Round 3 -> "x1"
  const round: AnyRound = n >= 3 ? (`x${n - 2}` as AnyRound) : n === 2 ? "hr" : "technical";
  const closed = a.final_decision === "rejected";
  const eligible = !closed && (round === "technical" ? Boolean(a.result?.shortlisted) : stage === `r${n}_invited` || stage === `r${n}_booked`);
  return { round, roundLabel: roundLabel(round, a.job?.config), eligible, booking: toBooking(a.rounds ? a.rounds[round] : a.booking) };
}
