import { getInterview } from "@/lib/interviewStore";
import { json, publicView } from "@/lib/interviewServer";
import { getPosition } from "@/lib/positions";
import { DEFAULT_POLICY } from "@/lib/interviewTypes";

// GET /api/interviews/:id → candidate-safe info (no questions, no code)
// GET /api/interviews/:id?full=1 → full record for HR (add HR auth before production)
export async function GET(request: Request, ctx: RouteContext<"/api/interviews/[id]">) {
  const { id } = await ctx.params;
  const iv = await getInterview(id);
  if (!iv) return json({ error: "Interview not found." }, 404);
  if (new URL(request.url).searchParams.get("full") === "1") {
    const { sessionToken: _t, accessCode: _c, ...rest } = iv;
    return json(rest);
  }
  const view: ReturnType<typeof publicView> & { questionCount?: number } = publicView(iv);
  if (iv.status === "scheduled") {
    const position = await getPosition(iv.jobId).catch(() => null);
    const rc = position?.config.rounds?.[iv.round === "hr" ? "hr" : "technical"];
    const xm = /^x(\d+)$/.exec(String(iv.round)); // an added round (Round 3 ...) has its own questions
    const inBlocks = (xm ? position?.config.extraRounds?.[Number(xm[1]) - 1]?.blocks ?? [] : (position?.config.blocks ?? []).filter((b) => b.round === (iv.round === "hr" ? "hr" : "technical"))).reduce((n, b) => n + b.questions.filter((q) => q.text.trim()).length, 0);
    if (inBlocks) view.questionCount = inBlocks; // HR built the interview in blocks: that is the exact number of questions
    else if (rc?.questions) view.questionCount = rc.questions;
  }
  // Before the interview starts the policy is not stored yet, so use what HR set for this role (default: screen share on).
  if (iv.status === "scheduled" && !iv.proctorPolicy) {
    const position = await getPosition(iv.jobId).catch(() => null);
    view.requireScreenShare = position?.config.proctoring?.requireScreenShare ?? DEFAULT_POLICY.requireScreenShare;
  }
  return json(view);
}
