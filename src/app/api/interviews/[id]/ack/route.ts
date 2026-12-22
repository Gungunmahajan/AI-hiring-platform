import { updateInterview } from "@/lib/interviewStore";
import { authorise, json } from "@/lib/interviewServer";

// POST /api/interviews/:id/ack { questionId } → the candidate's clock for this question starts now (the question has been spoken).
// Without it the clock started when the question was chosen, so slow speech or a slow face counted against the candidate.
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/ack">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;
  const body = (await request.json().catch(() => ({}))) as { questionId?: string };
  const res = await updateInterview(id, (i) => {
    const q = i.questions[i.currentIndex];
    if (i.status !== "in_progress" || !q || q.id !== body.questionId) return false;
    i.questionIssuedAt = new Date().toISOString();
    if (i.stage !== "completing") i.stage = q.kind === "follow_up" ? "follow_up" : "in_progress";
    return true;
  });
  return json({ ok: Boolean(res?.result) });
}
