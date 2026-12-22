import { authorise, json } from "@/lib/interviewServer";

// POST /api/interviews/:id/stt-token → a short-lived Speechmatics token for the room's speech-to-text.
// The real API key (SPEECHMATICS_API_KEY in .env.local) stays on the server. Without it the room uses the browser's own recognizer.
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/stt-token">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;

  const key = process.env.SPEECHMATICS_API_KEY;
  if (!key) return json({ enabled: false });
  try {
    const res = await fetch("https://mp.speechmatics.com/v1/api_keys?type=rt", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: 3600 }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.warn(`[stt] Speechmatics refused the key (${res.status}); using the browser recognizer`);
      return json({ enabled: false });
    }
    const d = (await res.json()) as { key_value?: string };
    if (!d.key_value) return json({ enabled: false });
    const region = process.env.SPEECHMATICS_REGION === "us" ? "us" : "eu";
    return json({ enabled: true, jwt: d.key_value, url: `wss://${region}.rt.speechmatics.com/v2`, language: process.env.SPEECHMATICS_LANGUAGE || "en" });
  } catch (e) {
    console.warn("[stt] Speechmatics unreachable; using the browser recognizer", e);
    return json({ enabled: false });
  }
}
