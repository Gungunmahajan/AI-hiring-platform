import { getPosition } from "@/lib/positions";
import { greeting } from "@/lib/interviewTypes";
import { prepareSpeech } from "@/lib/tts";
import { questionFingerprint, takePrepared } from "@/lib/prefetch";
import { resolveJob } from "@/lib/jobStore";
import { generateQuestions } from "@/lib/interviewAI";
import { getInterview, newSessionToken, updateInterview } from "@/lib/interviewStore";
import { joinWindow, json, publicView, questionView } from "@/lib/interviewServer";
import { clientIp, InterviewServiceError, serviceFetch } from "@/lib/interviewService";

type JoinCheck = { status: string; opens_at?: string; closes_at?: string };
const JOIN_MESSAGES: Record<string, [number, string]> = {
  invalid: [403, "This joining link is not valid."],
  revoked: [410, "This joining link was replaced because your interview was rescheduled. Please use the latest email."],
  expired: [410, "This interview slot has expired. Please book a new slot."],
  cancelled: [409, "This interview was cancelled."],
  finished: [409, "This interview has already finished."],
  in_progress: [409, "This interview is already running in another browser. Only one session is allowed."],
  too_early: [425, "The interview room is not open yet."],
};

type Check = Record<string, { ok: boolean; detail?: string }>;
const REQUIRED_VIDEO = ["camera", "lighting", "microphone", "network", "fullscreen", "singleScreen", "extensions", "browser", "devtools"];
const REQUIRED_VOICE = REQUIRED_VIDEO.filter((k) => k !== "camera" && k !== "lighting");

// POST /api/interviews/:id/start { accessCode, systemCheck } → locks the room to this browser, returns first question
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/start">) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as { accessCode?: string; joinToken?: string; systemCheck?: Check; mode?: "video" | "voice" };
  const iv = await getInterview(id);
  if (!iv) return json({ error: "Interview not found." }, 404);

  if (iv.fromBooking) {
    // Booked interviews are admitted by the emailed link token, re-validated against the booking right now.
    if (!body.joinToken) return json({ error: "Please open the joining link from your confirmation email." }, 403);
    try {
      const r = await serviceFetch<JoinCheck>("POST", "/api/join/validate", {
        interview_id: id,
        token: body.joinToken,
        ip: clientIp(request) ?? null,
        user_agent: request.headers.get("user-agent")?.slice(0, 255) ?? null,
        record_use: true,
      });
      if (!r.ok) return json({ error: "Could not verify your joining link. Please try again." }, 502);
      if (r.data.status !== "ok") {
        const [status, error] = JOIN_MESSAGES[r.data.status] ?? [409, "This interview can't be joined right now."];
        return json({ error, status: r.data.status }, status);
      }
    } catch (e) {
      if (e instanceof InterviewServiceError) return json({ error: "The interview service is unavailable. Please try again in a moment." }, 503);
      throw e;
    }
  } else if (String(body.accessCode ?? "").trim() !== iv.accessCode) return json({ error: "Wrong access code." }, 403);

  const now = Date.now();
  const w = joinWindow(iv);
  if (iv.status === "scheduled" && now > w.closesAt) {
    await updateInterview(id, (i) => void (i.status = "expired"));
    return json({ error: "This interview slot has expired. Please reschedule.", status: "expired" }, 410);
  }
  if (iv.status === "scheduled" && now < w.opensAt) {
    return json({ error: `The room opens at ${new Date(w.opensAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST.`, opensAt: w.opensAt }, 425);
  }
  if (iv.status === "in_progress") return json({ error: "This interview is already running in another browser. Only one session is allowed." }, 409);
  if (iv.status !== "scheduled") return json({ error: `This interview is ${iv.status}.`, status: iv.status }, 409);

  // Server re-validates the system check; the client can't skip required items.
  const mode = body.mode === "voice" ? "voice" : "video";
  if (mode === "voice" && !iv.voiceOnlyApproved) return json({ error: "Voice-only mode has not been approved for this interview." }, 403);
  const check = body.systemCheck ?? {};
  const failed = (mode === "voice" ? REQUIRED_VOICE : REQUIRED_VIDEO).filter((k) => !check[k]?.ok);
  if (failed.length) return json({ error: `System check not passed: ${failed.join(", ")}.` }, 412);

  const job = await resolveJob(iv.jobId);
  if (!job) return json({ error: "Job no longer exists." }, 404);
  prepareSpeech(greeting(iv.candidateName.split(" ")[0] ?? "")); // the greeting's voice is made while the questions are written, so it plays at once
  const position = await getPosition(iv.jobId); // HR input: questions, topics, difficulty and time per round
  const prepared = await takePrepared({ id, jobId: iv.jobId, candidateName: iv.candidateName, round: iv.round, durationMin: iv.durationMin }, questionFingerprint(job, position?.config)); // questions HR changed after they were prepared are written again from the latest version
  const { questions, engine } = prepared ?? (await generateQuestions(job, iv.candidateName, iv.round ?? "technical", position?.config, iv.durationMin));

  const token = newSessionToken();
  // The booking record is the source of truth for the window and for cancellations.
  if (iv.fromBooking) {
    try {
      const m = await serviceFetch<{ code?: string }>("POST", "/api/interviews/mark-started", { interview_id: id });
      if (!m.ok) return json({ error: typeof m.data.detail === "string" ? m.data.detail : "This interview can't be started.", status: m.data.code }, m.status >= 500 ? 502 : m.status);
    } catch (e) {
      if (e instanceof InterviewServiceError) return json({ error: "The interview service is unavailable. Please try again in a moment." }, 503);
      throw e;
    }
  }

  const res = await updateInterview(id, (i) => {
    if (i.status !== "scheduled") return false; // lost a race with another browser
    i.status = "in_progress";
    i.stage = "introduction"; // the welcome + "Are you ready?" comes first
    i.proctorPolicy = position?.config.proctoring;
    i.sessionToken = token;
    i.startedAt = new Date().toISOString();
    i.questions = questions;
    i.currentIndex = 0;
    i.questionIssuedAt = new Date().toISOString();
    i.systemCheck = check;
    i.engine = engine;
    i.mode = mode;
    return true;
  });
  if (!res?.result) return json({ error: "This interview is already running in another browser." }, 409);

  return json({ token, interview: publicView(res.interview), question: questionView(res.interview, res.interview.questions[0]), engine });
}
