import { updateInterview } from "@/lib/interviewStore";
import { authorise, json } from "@/lib/interviewServer";

// POST /api/interviews/:id/draft { questionId, text, typedChars, pastedChars }
// Keeps the answer the candidate is giving right now. If the interview ends before they submit it (proctoring,
// time limit, leaving), that half answer is still evaluated and counted. It is replaced by the real answer on submit.
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/draft">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;
  const body = (await request.json().catch(() => ({}))) as { questionId?: string; text?: string; typedChars?: number; pastedChars?: number };
  const text = String(body.text ?? "").trim().slice(0, 8000);
  await updateInterview(id, (i) => {
    const q = i.questions[i.currentIndex];
    if (i.status !== "in_progress" || !q || q.id !== body.questionId) return false;
    i.draft = { questionId: q.id, text, typedChars: Number(body.typedChars) || 0, pastedChars: Number(body.pastedChars) || 0, at: new Date().toISOString() };
    return true;
  });
  return json({ ok: true });
}
