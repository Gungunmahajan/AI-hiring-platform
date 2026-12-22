import { updateInterview } from "@/lib/interviewStore";
import { json } from "@/lib/interviewServer";
import { requireAdmin } from "@/lib/adminAuth";
import { canOpenInterview } from "@/lib/hrScopeData";
import { getInterview } from "@/lib/interviewStore";

// POST /api/interviews/:id/voice-only { approved } → HR approves a camera-free interview (HR of that company only)
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/voice-only">) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await ctx.params;
  const iv = await getInterview(id);
  if (!iv || !(await canOpenInterview(iv))) return json({ error: "Interview not found." }, 404);
  const body = (await request.json().catch(() => ({}))) as { approved?: boolean };
  const res = await updateInterview(id, (i) => {
    if (i.status !== "scheduled") return false;
    i.voiceOnlyApproved = Boolean(body.approved);
    return true;
  });
  if (!res) return json({ error: "Interview not found." }, 404);
  if (!res.result) return json({ error: "Only scheduled interviews can be changed." }, 409);
  return json({ voiceOnlyApproved: res.interview.voiceOnlyApproved });
}
