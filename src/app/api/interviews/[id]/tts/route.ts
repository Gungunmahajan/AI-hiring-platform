import { authorise, json } from "@/lib/interviewServer";
import { speech, ttsEnabled } from "@/lib/tts";

// POST /api/interviews/:id/tts  { text } → audio of the interviewer's voice.
// Optional engine chosen with env vars; with none set this answers 501 and the room uses the browser voice.
//   TTS_ENGINE=edge  → the `edge-tts` Python package (Microsoft neural voices, needs internet; the text leaves this server).
//                      TTS_PYTHON = python with edge-tts installed, TTS_VOICE = voice (default en-IN-NeerjaNeural).
//   TTS_ENGINE=piper → local Piper: TTS_PIPER_BIN = piper binary, TTS_PIPER_MODEL = .onnx voice. Offline.
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/tts">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;
  if (!ttsEnabled()) return json({ enabled: false }, 501);

  const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, 1200) : "";
  if (!text) return json({ error: "Nothing to say." }, 400);

  const s = await speech(text);
  if (!s) return json({ error: "Voice is unavailable right now." }, 502);
  return new Response(s.data as BodyInit, { headers: { "content-type": s.type, "cache-control": "no-store" } });
}
