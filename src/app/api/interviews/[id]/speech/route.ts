import { execFile } from "node:child_process";
import path from "node:path";
import { authorise, json } from "@/lib/interviewServer";

// POST /api/interviews/:id/speech { text } → { audio (base64 mp3), words, wtimes, wdurations } for the 3D interviewer:
// her voice plus when each word is spoken, so her lips can follow it. Same voice engine as /tts (edge-tts).
const cache = new Map<string, string>();
// The same line asked for twice (prefetch + the real ask) shares one run, and at most 2 voices are made at once: piling them up made each one take 20-70 s.
const inflight = new Map<string, Promise<string>>();
let active = 0;
const waiting: { go: () => void; urgent: boolean }[] = [];
// A line the interviewer needs right now goes before the ones only made ahead of time. A freed slot is handed straight to the next in line.
async function slot<T>(fn: () => Promise<T>, urgent: boolean): Promise<T> {
  if (active >= 2) await new Promise<void>((go) => (urgent ? waiting.unshift({ go, urgent }) : waiting.push({ go, urgent })));
  else active++;
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next.go();
    else active--;
  }
}

export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/speech">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;
  if (process.env.TTS_ENGINE !== "edge") return json({ enabled: false }, 501);

  const body = (await request.json().catch(() => null)) as { text?: unknown; urgent?: unknown } | null;
  const urgent = body?.urgent === true;
  const text = typeof body?.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, 1200) : "";
  if (!text) return json({ error: "Nothing to say." }, 400);

  let out = cache.get(text);
  if (!out) {
    let run = inflight.get(text);
    if (!run) {
      run = slot(
        () =>
          (async () => {
            // the voice service sometimes fails on the first try: try again once before giving up
            for (let t = 0; ; t++) {
              try {
                return await new Promise<string>((res, rej) =>
                  execFile(
                    process.env.TTS_PYTHON || "python",
                    [path.join(process.cwd(), "scripts", "tts_words.py"), text, process.env.TTS_VOICE || "en-IN-NeerjaNeural", process.env.TTS_RATE || "-10%"],
                    { timeout: 25_000, maxBuffer: 20_000_000 },
                    (e, so) => (e ? rej(e) : res(so)),
                  ),
                );
              } catch (e) {
                if (t >= 1) throw e;
              }
            }
          })(),
        urgent,
      ).finally(() => inflight.delete(text));
      inflight.set(text, run);
    }
    try {
      out = await run;
    } catch {
      return json({ error: "Voice is unavailable right now." }, 502);
    }
    if (cache.size > 40) cache.clear();
    cache.set(text, out);
  }
  return new Response(out, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
