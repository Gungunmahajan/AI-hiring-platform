import { authorise, json } from "@/lib/interviewServer";
import { startAvatar, stopAvatar, tavusEnabled } from "@/lib/tavus";

// POST /api/interviews/:id/avatar → { url } the Tavus room for the lip-synced interviewer (501 when Tavus is not set up: the room keeps the photo + voice).
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/avatar">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;
  if (!tavusEnabled()) return json({ enabled: false }, 501);
  const a = await startAvatar(id, auth.iv.durationMin);
  if (!a) return json({ error: "The video interviewer is unavailable right now." }, 502);
  return json({ url: a.url, conversationId: a.conversationId });
}

// DELETE /api/interviews/:id/avatar → ends the Tavus session.
export async function DELETE(request: Request, ctx: RouteContext<"/api/interviews/[id]/avatar">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;
  await stopAvatar(id);
  return json({ ok: true });
}
