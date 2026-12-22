import { json } from "@/lib/interviewServer";
import { getInterview, updateInterview } from "@/lib/interviewStore";

// POST /api/interviews/:id/feedback  { rating: 1-5, comment?: string }
// The candidate's review of the interview experience, sent after the interview ends. Saved once per interview.
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/feedback">) {
  const { id } = await ctx.params;
  const iv = await getInterview(id);
  if (!iv) return json({ error: "Interview not found." }, 404);
  const token = request.headers.get("x-session-token");
  if (!token || token !== iv.sessionToken) return json({ error: "Your session expired." }, 401);
  if (iv.status !== "completed" && iv.status !== "terminated") return json({ error: "The interview has not ended yet." }, 409);
  if (iv.candidateFeedback) return json({ done: true });
  const body = (await request.json().catch(() => null)) as { rating?: unknown; comment?: unknown } | null;
  const rating = Number(body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json({ error: "Please pick a rating." }, 400);
  const comment = typeof body?.comment === "string" ? body.comment.trim().slice(0, 1000) : "";
  await updateInterview(id, (i) => {
    i.candidateFeedback = { rating, comment, at: new Date().toISOString() };
  });
  return json({ done: true });
}
