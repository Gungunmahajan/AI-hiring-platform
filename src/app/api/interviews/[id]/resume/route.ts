import { updateInterview } from "@/lib/interviewStore";
import { authorise, json, publicView, questionView } from "@/lib/interviewServer";

// POST /api/interviews/:id/resume → rejoin after a reload / network drop (same browser session token only)
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/resume">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;
  const body = (await request.json().catch(() => ({}))) as { offlineSec?: number };

  const res = await updateInterview(id, (i) => {
    i.reconnects = (i.reconnects ?? 0) + 1;
    i.events.push({ type: "network_lost", severity: "info", detail: `rejoined after ${Math.round(Number(body.offlineSec) || 0)}s`, at: new Date().toISOString() });
  });
  const iv = res!.interview;
  const q = iv.questions[iv.currentIndex];
  // Timers keep running on the server while the candidate is away.
  const elapsed = Math.floor((Date.now() - new Date(iv.questionIssuedAt ?? Date.now()).getTime()) / 1000);
  return json({ interview: publicView(iv), question: questionView(iv, q), remainingSec: Math.max(5, (q?.timeLimitSec ?? 0) - elapsed) });
}
