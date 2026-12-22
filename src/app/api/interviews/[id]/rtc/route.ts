import { InterviewServiceError, livekitAccess } from "@/lib/livekit";
import { updateInterview } from "@/lib/interviewStore";
import { authorise, json } from "@/lib/interviewServer";

// POST /api/interviews/:id/rtc → LiveKit token for the candidate (camera + microphone only).
// Requires the room's session token, so only the browser that started the interview can join.
// The token is minted by the Python interview service; the LiveKit secret never reaches this app or the browser.
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/rtc">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;
  const iv = auth.iv;

  try {
    const lk = await livekitAccess(id, "candidate", iv.candidateName);
    if (!lk) return json({ enabled: false });
    if (!iv.rtc) await updateInterview(id, (i) => void (i.rtc = true));
    return json({ enabled: true, url: lk.url, token: lk.token, room: lk.room });
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: e.message }, 503);
    throw e;
  }
}
