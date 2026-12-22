import { authorise, json } from "@/lib/interviewServer";

// POST /api/interviews/:id/simli → { session_token } for the live Simli face. The API key stays on the server;
// the browser only gets a short-lived token for this interview. 501 when Simli is not set up (the room keeps the 3D face).
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/simli">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;
  const key = process.env.SIMLI_API_KEY;
  if (!key) return json({ enabled: false }, 501);
  try {
    const r = await fetch("https://api.simli.ai/compose/token", {
      method: "POST",
      headers: { "content-type": "application/json", "x-simli-api-key": key },
      body: JSON.stringify({
        faceId: process.env.SIMLI_FACE_ID || "14c60d62-6ebf-424d-b626-1f4f91c33b04",
        apiVersion: "v2",
        handleSilence: true,
        maxSessionLength: Math.max(600, Math.round((auth.iv.durationMin ?? 30) * 60 + 600)),
        maxIdleTime: 300,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) return json({ error: "The video interviewer is unavailable right now." }, 502);
    const d = (await r.json()) as { session_token?: string };
    if (!d.session_token) return json({ error: "The video interviewer is unavailable right now." }, 502);
    return json({ session_token: d.session_token });
  } catch {
    return json({ error: "The video interviewer is unavailable right now." }, 502);
  }
}
