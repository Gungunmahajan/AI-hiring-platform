import { resolveJob } from "@/lib/jobStore";
import { evaluateAnswer, isOffTopic } from "@/lib/interviewAI";
import { converseTurn, localAck } from "@/lib/converse";
import { getInterview, updateInterview } from "@/lib/interviewStore";
import { authorise, finalize, json, publicView, questionView, trackEval } from "@/lib/interviewServer";

const GRACE_SEC = 20;
const RETRY_SEC = 60; // extra time when the AI asked the candidate to repeat an answer it could not hear

// POST /api/interviews/:id/answer { questionId, text, typedChars, pastedChars }
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/answer">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;
  const iv = auth.iv;

  const body = (await request.json().catch(() => ({}))) as { questionId?: string; text?: string; typedChars?: number; pastedChars?: number; retries?: number };
  const q = iv.questions[iv.currentIndex];
  if (!q || body.questionId !== q.id) return json({ error: "Out-of-order answer.", question: questionView(iv, q) }, 409);

  const text = String(body.text ?? "").trim().slice(0, 8000);
  const issued = new Date(iv.questionIssuedAt ?? iv.startedAt ?? Date.now()).getTime();
  const durationSec = Math.max(1, Math.round((Date.now() - issued) / 1000));
  const timedOut = durationSec > q.timeLimitSec + GRACE_SEC + Math.min(2, Math.max(0, Number(body.retries) || 0)) * RETRY_SEC;

  const job = await resolveJob(iv.jobId);
  if (!job) return json({ error: "This job could not be found. Please contact the hiring team." }, 404);
  // Speed: the candidate must hear the next question straight away. So the answer is saved and the next question returned at once;
  // the careful AI scoring of this answer runs in the background (and is always finished before the report is built).
  const words = text.split(/\s+/).filter(Boolean).length;

  // The interviewer listens first: a short "repeat that" / "I didn't understand" is answered, not scored. Only short replies are checked.
  const maybeRequest = Boolean(text) && words <= 18 && /repeat|again|pardon|sorry|didn'?t (hear|understand|get)|not clear|what do you mean|explain|rephrase|clarif|meaning|dobara|phir se|fir se|samajh|matlab/i.test(text);
  const turn = maybeRequest ? await converseTurn(job, q, text, iv.candidateName.split(" ")[0] ?? "") : null;
  if (turn && turn.intent !== "answer") return json({ clarify: true, say: turn.say });

  // Only a very short reply that has nothing to do with the question (noise, a stray word) is asked again, once. A real answer always moves on.
  const tries = Math.min(2, Math.max(0, Number(body.retries) || 0));
  if (text && tries < 1 && !timedOut && words < 15 && isOffTopic(q, text)) return json({ retry: true });

  const typedChars = Number(body.typedChars) || 0;
  const pastedChars = Number(body.pastedChars) || 0;
  const noAnswer = { score: 0, relevance: 0, depth: 0, communication: 0, feedback: "No answer given.", flags: [] as string[] };
  if (timedOut) noAnswer.flags.push(`Answered after the time limit (${durationSec}s / ${q.timeLimitSec}s)`);

  const res = await updateInterview(id, (i) => {
    if (i.status !== "in_progress" || i.questions[i.currentIndex]?.id !== q.id) return "stale" as const;
    i.answers.push({
      questionId: q.id,
      text,
      startedAt: new Date(issued).toISOString(),
      submittedAt: new Date().toISOString(),
      durationSec,
      typedChars,
      pastedChars,
      eval: text ? undefined : noAnswer,
    });
    i.currentIndex += 1;
    i.questionIssuedAt = new Date().toISOString();
    const last = i.currentIndex >= i.questions.length;
    i.stage = last ? "completing" : "in_progress";
    return last ? ("done" as const) : ("next" as const);
  });
  if (!res || res.result === "stale") return json({ error: "Interview state changed. Reload the room." }, 409);

  if (text) {
    trackEval(
      id,
      evaluateAnswer(job, q, { text, durationSec, typedChars, pastedChars }, false)
        .then(({ eval: ev }) => {
          if (timedOut) ev.flags.push(`Answered after the time limit (${durationSec}s / ${q.timeLimitSec}s)`);
          return updateInterview(id, (i) => {
            const a = i.answers.find((x) => x.questionId === q.id);
            if (a) a.eval = ev;
          });
        })
        .catch((e) => console.error(`[interview] scoring failed for ${id}/${q.id}`, e)),
    );
  }

  // Total-time limit: interview ends when the overall duration is used up.
  const overTime = Date.now() - new Date(res.interview.startedAt!).getTime() > (res.interview.durationMin + 5) * 60_000;
  if (res.result === "done" || overTime) {
    // The interview is NOT completed yet: the AI still has to say the closing message. The room calls /end when she finishes;
    // if it never does (tab closed), this safety net completes the interview a little later. finalize() is safe to run twice.
    const reason = overTime && res.result !== "done" ? "Interview time limit reached" : undefined;
    await updateInterview(id, (i) => void (i.stage = "completing"));
    setTimeout(() => void finalize(id, "completed", reason).catch(() => {}), 90_000);
    const cur = (await getInterview(id)) ?? res.interview;
    return json({ done: true, reason, interview: publicView(cur) });
  }
  return json({ done: false, ack: localAck(text, { first: res.interview.candidateName.split(" ")[0], answered: res.interview.currentIndex, total: res.interview.questions.length }), isFollowUp: false, question: questionView(res.interview, res.interview.questions[res.interview.currentIndex]) });
}
