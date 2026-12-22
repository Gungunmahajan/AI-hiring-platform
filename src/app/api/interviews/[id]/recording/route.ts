import { appendFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { getInterview } from "@/lib/interviewStore";
import { json } from "@/lib/interviewServer";

export const RECORDINGS_DIR = path.join(process.cwd(), "data", "recordings");
const MAX_BYTES = 600 * 1024 * 1024; // one interview's recording
const MAX_CHUNK = 16 * 1024 * 1024;

// POST /api/interviews/:id/recording  (body: the next chunk of the browser's MediaRecorder, in order)
// The room sends a chunk every few seconds while the interview runs, so a closed tab loses at most a few seconds.
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/recording">) {
  const { id } = await ctx.params;
  // Not authorise(): the last chunk is sent right as the interview ends, so it must still be accepted for a few minutes after.
  const iv = await getInterview(id);
  if (!iv) return json({ error: "Interview not found." }, 404);
  const token = request.headers.get("x-session-token");
  if (!token || token !== iv.sessionToken) return json({ error: "Session expired." }, 401);
  const endedAgo = iv.endedAt ? Date.now() - new Date(iv.endedAt).getTime() : 0;
  if (iv.status !== "in_progress" && !(iv.endedAt && endedAgo < 3 * 60_000)) return json({ error: "Interview is not in progress.", status: iv.status }, 409);
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return json({ error: "Bad id." }, 400);

  const buf = Buffer.from(await request.arrayBuffer());
  if (buf.length === 0 || buf.length > MAX_CHUNK) return json({ error: "Bad chunk." }, 400);
  const file = path.join(RECORDINGS_DIR, `${id}.webm`);
  await mkdir(RECORDINGS_DIR, { recursive: true });
  const size = await stat(file).then((s) => s.size).catch(() => 0);
  if (size + buf.length > MAX_BYTES) return json({ error: "Recording limit reached." }, 413);
  await appendFile(file, buf);
  return json({ ok: true, bytes: size + buf.length });
}
