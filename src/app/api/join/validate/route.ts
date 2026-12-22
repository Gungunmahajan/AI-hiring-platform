import { clientIp, InterviewServiceError, serviceFetch } from "@/lib/interviewService";
import type { InterviewRound } from "@/lib/interviewTypes";
import { json } from "@/lib/interviewServer";
import { ensureBookedInterview } from "@/lib/interviewStore";
import { prepareInterview } from "@/lib/prefetch";

type Validation = {
  status: string;
  interview?: { id: string; status: string; job_id: string; job_title: string; candidate_name: string; candidate_email: string; starts_at: string; duration_minutes: number; timezone: string; round?: string };
  opens_at?: string;
  closes_at?: string;
  server_time?: string;
};

// POST /api/join/validate { interviewId, token } → state of an emailed joining link.
// Validation (token, candidate, booking status, time window, revoked/expired) happens in the interview service.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { interviewId?: unknown; token?: unknown };
  const interviewId = typeof body.interviewId === "string" ? body.interviewId.slice(0, 64) : "";
  const token = typeof body.token === "string" ? body.token.slice(0, 128) : "";
  if (!interviewId || !token) return json({ status: "invalid" });
  try {
    const r = await serviceFetch<Validation>("POST", "/api/join/validate", {
      interview_id: interviewId,
      token,
      ip: clientIp(request) ?? null,
      user_agent: request.headers.get("user-agent")?.slice(0, 255) ?? null,
    });
    if (!r.ok) return json({ error: "We couldn't verify your link right now. Please try again." }, 502);
    const d = r.data;
    if (!d.interview || !["ok", "too_early", "in_progress"].includes(d.status)) return json({ status: d.status });

    // Make sure the room has a record for this booking (and its time is current) before the candidate enters.
    await ensureBookedInterview({
      id: d.interview.id,
      jobId: d.interview.job_id,
      jobTitle: d.interview.job_title,
      candidateName: d.interview.candidate_name,
      candidateEmail: d.interview.candidate_email,
      scheduledAt: d.interview.starts_at,
      durationMin: d.interview.duration_minutes,
      round: toRound(d.interview.round),
    });
    // start writing the questions and the greeting's voice now, while the candidate reads the guidelines and checks devices
    if (d.status === "ok" || d.status === "too_early") {
      prepareInterview({ id: d.interview.id, jobId: d.interview.job_id, candidateName: d.interview.candidate_name, round: toRound(d.interview.round), durationMin: d.interview.duration_minutes });
    }
    return json({
      status: d.status,
      jobTitle: d.interview.job_title,
      candidateName: d.interview.candidate_name,
      startsAt: d.interview.starts_at,
      durationMin: d.interview.duration_minutes,
      timezone: d.interview.timezone,
      opensAt: d.opens_at,
      closesAt: d.closes_at,
      serverTime: d.server_time,
    });
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: "The interview service is unavailable. Please try again in a moment." }, 503);
    throw e;
  }
}

/** The booking's round key: "technical", "hr" or an extra round "x1", "x2" ... (anything else is Round 1). */
function toRound(r: string | undefined): InterviewRound {
  return r === "hr" || (r !== undefined && /^x[1-9]\d?$/.test(r)) ? (r as InterviewRound) : "technical";
}
