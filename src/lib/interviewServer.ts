// Server-side helpers shared by the /api/interviews routes.
import { signApplicationRef } from "./applicationRef";
import { getPosition } from "./positions";
import { resolveJob } from "./jobStore";
import { buildReport, evaluateAnswer } from "./interviewAI";
import { getInterview, updateInterview } from "./interviewStore";
import { closeLiveKitRoom } from "./livekit";
import { stopAvatar } from "./tavus";
import { interviewServiceEnabled, serviceFetch } from "./interviewService";
import type { Interview, InterviewReport, InterviewStatus, Question } from "./interviewTypes";
import { DEFAULT_POLICY, RULES } from "./interviewTypes";
import { roundLabel } from "./hrConfig";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function joinWindow(iv: Interview) {
  const at = new Date(iv.scheduledAt).getTime();
  // JOIN_LATE_MINUTES (same name as the interview service's setting) can widen the window, e.g. for demos.
  const late = Number(process.env.JOIN_LATE_MINUTES) || RULES.joinLateMin;
  return { opensAt: at - RULES.joinEarlyMin * 60_000, closesAt: at + late * 60_000 };
}

/** Candidate-safe view: never leaks questions ahead of time, other answers, scores or the access code. */
export function publicView(iv: Interview) {
  const w = joinWindow(iv);
  return {
    id: iv.id,
    jobId: iv.jobId,
    jobTitle: iv.jobTitle,
    candidateName: iv.candidateName,
    scheduledAt: iv.scheduledAt,
    durationMin: iv.durationMin,
    status: iv.status,
    stage: iv.stage ?? (iv.status === "scheduled" ? "waiting" : iv.status === "completed" ? "completed" : "in_progress"),
    opensAt: new Date(w.opensAt).toISOString(),
    closesAt: new Date(w.closesAt).toISOString(),
    warnings: iv.warnings,
    maxWarnings: iv.proctorPolicy?.maxWarnings ?? RULES.maxWarnings,
    requireScreenShare: iv.proctorPolicy ? Boolean(iv.proctorPolicy.requireScreenShare) : DEFAULT_POLICY.requireScreenShare,
    endReason: iv.endReason,
    voiceOnlyApproved: Boolean(iv.voiceOnlyApproved),
    mode: iv.mode,
    round: iv.round ?? "technical",
    startedAt: iv.startedAt ?? null,
    companyName: iv.completion?.companyName ?? null,
    submittedAt: iv.completion?.submittedAt ?? null,
    resultWithin: iv.completion?.resultWithin ?? null,
  };
}

export function questionView(iv: Interview, q: Question | undefined) {
  if (!q) return null;
  const base = iv.questions.filter((x) => x.kind !== "follow_up").length;
  const number = iv.questions.slice(0, iv.currentIndex + 1).filter((x) => x.kind !== "follow_up").length;
  return { id: q.id, text: q.text, kind: q.kind, skill: q.skill, timeLimitSec: q.timeLimitSec, number, total: base, issuedAt: iv.questionIssuedAt, upcoming: iv.questions[iv.currentIndex + 1]?.text, more: iv.questions.slice(iv.currentIndex + 2, iv.currentIndex + 5).map((x) => x.text) }; // `upcoming`: the room makes her voice for it while the candidate answers
}

/** Loads the interview and checks the room's session token (one browser per interview). */
export async function authorise(req: Request, id: string) {
  const iv = await getInterview(id);
  if (!iv) return { error: json({ error: "Interview not found." }, 404) };
  const token = req.headers.get("x-session-token");
  if (!token || token !== iv.sessionToken) return { error: json({ error: "This interview is open in another browser or your session expired." }, 401) };
  if (iv.status !== "in_progress") return { error: json({ error: "Interview is not in progress.", status: iv.status }, 409), iv };
  return { iv };
}

/** Scoring runs in the background after each answer; finalize() waits for it. */
const pendingEvals = new Map<string, Set<Promise<unknown>>>();
export function trackEval(id: string, p: Promise<unknown>) {
  const set = pendingEvals.get(id) ?? new Set();
  pendingEvals.set(id, set);
  set.add(p);
  void p.finally(() => set.delete(p));
}

/** Every answer must be scored before the report: wait for the background scoring, then score any answer still missing a score. */
async function settleEvaluations(id: string, job: Awaited<ReturnType<typeof resolveJob>>) {
  const pending = [...(pendingEvals.get(id) ?? [])];
  if (pending.length) await Promise.race([Promise.allSettled(pending), new Promise((r) => setTimeout(r, 90_000))]);
  const iv = await getInterview(id);
  if (!iv || !job) return;
  const missing = iv.answers.filter((a) => a.text && !a.eval);
  await Promise.all(missing.map(async (a) => {
    const q = iv.questions.find((x) => x.id === a.questionId);
    if (!q) return;
    const { eval: ev } = await evaluateAnswer(job, q, { text: a.text, durationSec: a.durationSec, typedChars: a.typedChars, pastedChars: a.pastedChars }, false).catch(() => ({ eval: undefined }));
    if (ev) await updateInterview(id, (i) => { const x = i.answers.find((y) => y.questionId === a.questionId); if (x && !x.eval) x.eval = ev; });
  }));
}

/** End an interview and attach the AI report. Safe to call twice. */
export async function finalize(id: string, status: Extract<InterviewStatus, "completed" | "terminated">, reason?: string) {
  const ended = await updateInterview(id, (i) => {
    if (i.status !== "in_progress") return false; // a second call (timer, tab close, double click) does nothing: no duplicate report / emails
    i.status = status;
    i.stage = "evaluating";
    i.endedAt = new Date().toISOString();
    i.endReason = reason;
    return true;
  });
  if (!ended?.result) return ended?.interview;
  void closeLiveKitRoom(id); // disconnect everyone and delete the LiveKit room
  void stopAvatar(id); // end the Tavus video interviewer
  const job = await resolveJob(ended.interview.jobId);
  // The candidate was part-way through an answer when the interview ended: keep it, and mark it, instead of "Not answered".
  const iv0 = ended.interview;
  const dr = iv0.draft;
  const cur = iv0.questions[iv0.currentIndex];
  if (job && dr && cur && dr.questionId === cur.id && dr.text.length >= 3 && !iv0.answers.some((a) => a.questionId === cur.id)) {
    const startedAt = iv0.questionIssuedAt ?? iv0.startedAt ?? dr.at;
    const durationSec = Math.max(1, Math.round((new Date(dr.at).getTime() - new Date(startedAt).getTime()) / 1000));
    const { eval: ev } = await evaluateAnswer(job, cur, { text: dr.text, durationSec, typedChars: dr.typedChars, pastedChars: dr.pastedChars }, false).catch(() => ({ eval: undefined }));
    await updateInterview(id, (i) => {
      if (i.answers.some((a) => a.questionId === cur.id)) return;
      i.answers.push({
        questionId: cur.id, text: dr.text, startedAt, submittedAt: dr.at, durationSec, typedChars: dr.typedChars, pastedChars: dr.pastedChars, partial: true,
        eval: ev ? { ...ev, flags: [...ev.flags, "Partial answer: the interview ended before it was submitted"] } : undefined,
      });
      i.draft = undefined;
    });
  }
  await settleEvaluations(id, job).catch((e) => console.error(`[interview] scoring wait failed for ${id}`, e));
  const fresh = (await getInterview(id)) ?? ended.interview;
  let report: InterviewReport | undefined;
  let evalFailed = false;
  try {
    report = job ? await buildReport(job, fresh) : undefined;
  } catch (e) {
    evalFailed = true;
    console.error(`[interview] evaluation failed for ${id}`, e);
  }
  const pos = await getPosition(ended.interview.jobId).catch(() => null);
  const companyName = pos?.companyName ?? null;
  // HR's "result after N days" belongs to the LAST round (Round 2, or the last extra round); the other rounds do not announce a result.
  const extras = pos?.config.extraRounds ?? [];
  const lastRound = extras.length ? `x${extras.length}` : "hr";
  const resultHours = Math.round((pos?.config.rounds.hr.resultDelayDays ?? 2) * 24); // when HR's result mail goes out after the decision
  const resultWithin = ended.interview.round !== lastRound || resultHours <= 0 ? undefined : resultHours % 24 === 0 ? `${resultHours / 24} day${resultHours === 24 ? "" : "s"}` : `${resultHours} hours`;
  const done = await updateInterview(id, (i) => {
    if (report) i.report = report;
    i.stage = evalFailed || !report ? "failed" : "completed"; // the saved answers and transcript stay either way
    // Final submission record: shown on the completion screen; the confirmation email is tracked below.
    if (status === "completed") i.completion = { companyName, resultWithin, submittedAt: new Date().toISOString(), emailStatus: "pending" };
  });
  if (ended.interview.fromBooking && interviewServiceEnabled()) {
    // Saves the round score on the application; after Round 1 a pass (HR pass mark) sends the Round 2 invite.
    const next = (await getPosition(ended.interview.jobId).catch(() => null))?.config.nextInterview ?? { requireMilestones: true, requireQuestionMins: false };
    const failed = (report?.rules?.milestones ?? []).filter((m) => !m.passed);
    const gate: Gate = {
      reject: failed.some((m) => m.onFail === "reject"), // a milestone question below its minimum rejects the applicant on its own
      hold: failed.some((m) => m.onFail === "review"), // ...or leaves the decision to HR
      allowAuto: !(next.requireMilestones && failed.length) && !(next.requireQuestionMins && (report?.rules?.belowMin.length ?? 0) > 0),
    };
    // The service marks the interview ended first; only then the candidate confirmation email (sent once, retried safely) can go.
    void reportRoundResult(id, status, reason, status === "completed" && report ? report.overall / 10 : status === "terminated" ? 0 : null, gate).then(() => {
      if (status === "completed") return sendCompletionEmail(id);
    });
    // Notify HR (every HR user of the job's company) that this interview is finished.
    void serviceFetch("POST", "/api/hr/accounts/notify-result", {
      job_id: ended.interview.jobId,
      candidate: ended.interview.candidateName,
      round_name: roundLabel(ended.interview.round, pos?.config),
      outcome: status === "terminated" ? "Ended by proctoring" : "Completed",
      score: status === "completed" && report ? `${(report.overall / 10).toFixed(1)} / 10` : "n/a",
      report_path: `/hr/interviews/${id}`,
    }).catch((e) => console.error(`[interview-service] HR notify failed for ${id}`, e));
  }
  return done?.interview ?? ended.interview;
}

/** Emails the candidate that the interview is submitted. The service sends it only once and retries a failed send; the outcome is saved on the interview. */
async function sendCompletionEmail(id: string) {
  let emailStatus: "sent" | "failed" = "failed";
  try {
    const r = await serviceFetch<{ status?: string }>("POST", `/api/interviews/${id}/completion-email`, {});
    if (r.ok && (r.data.status === "sent" || r.data.status === "already_sent")) emailStatus = "sent";
  } catch (e) {
    console.error(`[interview-service] completion email failed for ${id}`, e);
  }
  await updateInterview(id, (i) => {
    if (i.completion) i.completion.emailStatus = emailStatus;
  });
}

type Ended = { round?: string; application_id?: string | null; stage?: string | null; pass_mark?: number | null; invite?: string; invite_delay_hours?: number; is_last?: boolean; next_round?: string | null };

type Gate = { reject: boolean; hold: boolean; allowAuto: boolean };

async function reportRoundResult(id: string, status: string, reason: string | undefined, score10: number | null, gate: Gate = { reject: false, hold: false, allowAuto: true }) {
  try {
    const r = await serviceFetch<Ended>("POST", "/api/interviews/mark-ended", {
      interview_id: id, status, reason: reason ?? null, score10: score10 === null ? null : Math.round(score10 * 10) / 10,
    });
    const d = r.data;
    if (!r.ok || !d.application_id || score10 === null) return;
    const decide = (decision: "selected" | "rejected") => serviceFetch("POST", `/api/applications/${d.application_id}/decision`, { decision });
    const doneStage = Boolean(d.stage && /^r\d+_done$/.test(d.stage));
    if (d.round === "technical" && d.stage === "r1_done" && d.is_last !== true) {
      // Round 1: a pass goes on to the next round (unless HR wants to approve it first); a fail is rejected automatically.
      if (gate.reject || score10 < (d.pass_mark ?? 7)) await decide("rejected");
      else if (d.invite === "auto" && gate.allowAuto && !gate.hold) await inviteToHrRound(d.application_id, d.invite_delay_hours ?? ROUND2_INVITE_DELAY_HOURS); // otherwise HR decides on the Applicants page
    } else if (doneStage && d.is_last === false) {
      // A middle round (Round 2 with Round 3+ after it, or Round 3+ with more after it): a fail is rejected, a pass invites the next round.
      if (gate.reject || score10 < (d.pass_mark ?? 6)) await decide("rejected");
      else if (!gate.hold) await inviteToHrRound(d.application_id, d.invite_delay_hours ?? ROUND2_INVITE_DELAY_HOURS);
    } else if (doneStage) {
      // The last round: its pass mark decides Selected / Rejected. HR can still change it on the dashboard.
      if (gate.reject) await decide("rejected");
      else if (!gate.hold) await decide(score10 >= (d.pass_mark ?? (d.round === "technical" ? 7 : 6)) ? "selected" : "rejected");
    }
  } catch (e) {
    console.error(`[interview-service] mark-ended failed for ${id}`, e);
  }
}

/** Moves the application to Round 2 and emails the candidate the schedule link (also used by the HR dashboard). */
/** The automatic Round 2 mail goes out one day after Round 1 (HR can still send it right away from the Applicants page). */
const ROUND2_INVITE_DELAY_HOURS = 24;

export async function inviteToHrRound(applicationId: string, delayHours = 0) {
  const base = (process.env.PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
  return serviceFetch("POST", `/api/applications/${applicationId}/advance`, {
    schedule_url: `${base}/interview/schedule/${signApplicationRef(applicationId)}`,
    delay_hours: delayHours,
  });
}
