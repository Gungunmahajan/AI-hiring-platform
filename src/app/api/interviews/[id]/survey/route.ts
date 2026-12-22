// Survey form round (written, no camera). POST { action: "start", accessCode, joinToken } → questions; POST { action: "submit", answers } → saves and marks.
import { resolveJob } from "@/lib/jobStore";
import { getPosition } from "@/lib/positions";
import { evaluateAnswer } from "@/lib/interviewAI";
import { getInterview, newSessionToken, updateInterview } from "@/lib/interviewStore";
import { authorise, finalize, json, publicView, trackEval } from "@/lib/interviewServer";
import { clientIp, InterviewServiceError, serviceFetch } from "@/lib/interviewService";
import { mcqEval, roundSetup, surveyQuestions, surveyView } from "@/lib/survey";
import type { Answer } from "@/lib/interviewTypes";

export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/survey">) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as { action?: string; accessCode?: string; joinToken?: string; answers?: Record<string, string>; pasted?: Record<string, number> };
  const iv = await getInterview(id);
  if (!iv) return json({ error: "Form not found." }, 404);
  const job = await resolveJob(iv.jobId);
  if (!job) return json({ error: "This job could not be found." }, 404);

  if (body.action === "submit") {
    const auth = await authorise(request, id);
    if (auth.error) return auth.error;
    const cur = auth.iv;
    const startedAt = new Date(cur.startedAt ?? Date.now()).getTime();
    const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    const answers: Answer[] = cur.questions.map((q) => {
      const raw = String(body.answers?.[q.id] ?? "").slice(0, 8000).trim();
      const now = new Date().toISOString();
      const base = { questionId: q.id, startedAt: new Date(startedAt).toISOString(), submittedAt: now, durationSec, typedChars: raw.length, pastedChars: Math.max(0, Number(body.pasted?.[q.id]) || 0) };
      if (q.qtype === "mcq") {
        const pick = raw === "" ? -1 : Number(raw);
        const text = q.options?.[pick] ?? "";
        return { ...base, text, eval: text ? mcqEval(q, pick) : { score: 0, relevance: 0, depth: 0, communication: 0, feedback: "No answer given.", flags: [] } };
      }
      return { ...base, text: raw, eval: raw ? undefined : { score: 0, relevance: 0, depth: 0, communication: 0, feedback: "No answer given.", flags: [] } };
    });
    const res = await updateInterview(id, (i) => {
      if (i.status !== "in_progress") return "stale" as const;
      i.answers = answers;
      i.currentIndex = i.questions.length;
      i.stage = "completing";
      return "ok" as const;
    });
    if (!res || res.result === "stale") return json({ error: "This form was already submitted." }, 409);
    for (const a of answers) {
      const q = cur.questions.find((x) => x.id === a.questionId);
      if (!q || q.qtype === "mcq" || !a.text) continue;
      trackEval(id, evaluateAnswer(job, q, { text: a.text, durationSec: a.durationSec, typedChars: a.typedChars, pastedChars: a.pastedChars }, false)
        .then(({ eval: ev }) => updateInterview(id, (i) => { const x = i.answers.find((y) => y.questionId === q.id); if (x) x.eval = ev; }))
        .catch((e) => console.error(`[survey] scoring failed for ${id}/${q.id}`, e)));
    }
    void finalize(id, "completed").catch((e) => console.error("[survey] finalize failed", e));
    return json({ done: true });
  }

  // ---- start (or come back to a form already open in this browser)
  if (iv.status === "in_progress") {
    if (!iv.sessionToken || request.headers.get("x-session-token") !== iv.sessionToken) return json({ error: "This form is open in another browser." }, 409);
    return json({ token: iv.sessionToken, interview: publicView(iv), questions: iv.questions.map(surveyView), startedAt: iv.startedAt, durationMin: iv.durationMin });
  }
  if (iv.fromBooking) {
    if (!body.joinToken) return json({ error: "Please open the link from your email." }, 403);
    try {
      const r = await serviceFetch<{ status: string }>("POST", "/api/join/validate", { interview_id: id, token: body.joinToken, ip: clientIp(request) ?? null, user_agent: request.headers.get("user-agent")?.slice(0, 255) ?? null, record_use: true });
      if (!r.ok) return json({ error: "Could not verify your link. Please try again." }, 502);
      if (r.data.status !== "ok") return json({ error: "This link can't be used right now.", status: r.data.status }, 409);
    } catch (e) {
      if (e instanceof InterviewServiceError) return json({ error: "The service is unavailable. Please try again in a moment." }, 503);
      throw e;
    }
  } else if (String(body.accessCode ?? "").trim() !== iv.accessCode) return json({ error: "Wrong access code." }, 403);
  if (iv.status !== "scheduled") return json({ error: `This form is ${iv.status}.`, status: iv.status }, 409);

  const position = await getPosition(iv.jobId);
  const questions = surveyQuestions(job, position?.config, iv.round);
  const setup = roundSetup(position?.config, iv.round);
  const durationMin = setup.minutes >= 5 ? setup.minutes : Math.max(5, Math.ceil(questions.reduce((n, q) => n + q.timeLimitSec, 0) / 60));
  const token = newSessionToken();
  if (iv.fromBooking) await serviceFetch("POST", "/api/interviews/mark-started", { interview_id: id }).catch(() => null);
  const res = await updateInterview(id, (i) => {
    if (i.status !== "scheduled") return false;
    i.status = "in_progress";
    i.stage = "in_progress";
    i.sessionToken = token;
    i.startedAt = new Date().toISOString();
    i.questions = questions;
    i.currentIndex = 0;
    i.durationMin = durationMin;
    i.survey = true;
    return true;
  });
  if (!res?.result) return json({ error: "This form is already open in another browser." }, 409);
  return json({ token, interview: publicView(res.interview), questions: questions.map(surveyView), startedAt: res.interview.startedAt, durationMin });
}
