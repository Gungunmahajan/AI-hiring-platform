import { updateInterview } from "@/lib/interviewStore";
import { authorise, finalize, json, publicView } from "@/lib/interviewServer";

// POST /api/interviews/:id/end → candidate finishes early
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/end">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;
  // The half answer on screen when "End interview" is pressed still counts.
  const body = (await request.json().catch(() => ({}))) as { questionId?: string; text?: string; typedChars?: number; pastedChars?: number; completed?: boolean };
  const text = String(body.text ?? "").trim().slice(0, 8000);
  if (text) {
    await updateInterview(id, (i) => {
      const q = i.questions[i.currentIndex];
      if (i.status !== "in_progress" || !q || q.id !== body.questionId) return false;
      i.draft = { questionId: q.id, text, typedChars: Number(body.typedChars) || 0, pastedChars: Number(body.pastedChars) || 0, at: new Date().toISOString() };
      return true;
    });
  }
  // completed: the AI finished the closing message after the last question; otherwise the candidate pressed End
  const final = await finalize(id, "completed", body.completed ? undefined : "Candidate ended the interview early");
  return json({ done: true, interview: final ? publicView(final) : null });
}
