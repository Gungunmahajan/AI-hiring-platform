import { connection } from "next/server";
import { InterviewServiceError, livekitAccess } from "@/lib/livekit";
import { getInterview } from "@/lib/interviewStore";
import { json } from "@/lib/interviewServer";
import { requireAdmin } from "@/lib/adminAuth";
import { canOpenInterview } from "@/lib/hrScopeData";

// GET /api/interviews/:id/watch → hidden, subscribe-only LiveKit token for HR live monitoring.
// Only the signed-in HR of the interview's own company (or a platform admin) gets a token: it shows the candidate's camera and voice.
export async function GET(_request: Request, ctx: RouteContext<"/api/interviews/[id]/watch">) {
  await connection();
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await ctx.params;
  const iv = await getInterview(id);
  if (!iv || !(await canOpenInterview(iv))) return json({ error: "Interview not found." }, 404);
  if (iv.status !== "scheduled" && iv.status !== "in_progress") return json({ error: "This interview is not live." }, 409);
  try {
    const lk = await livekitAccess(id, "observer", "Hiring team");
    if (!lk) return json({ enabled: false });
    return json({ enabled: true, url: lk.url, token: lk.token });
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: e.message }, 503);
    throw e;
  }
}
