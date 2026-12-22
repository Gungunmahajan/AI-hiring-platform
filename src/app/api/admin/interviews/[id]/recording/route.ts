import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { requireAdmin } from "@/lib/adminAuth";
import { getInterview } from "@/lib/interviewStore";
import { canOpenInterview } from "@/lib/hrScopeData";

// GET /api/admin/interviews/:id/recording  -> the candidate's recorded video (HR only). Supports Range so the player can seek.
export async function GET(request: Request, ctx: RouteContext<"/api/admin/interviews/[id]/recording">) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return Response.json({ error: "Not found" }, { status: 404 });
  const iv = await getInterview(id);
  if (!iv || !(await canOpenInterview(iv))) return Response.json({ error: "Not found" }, { status: 404 });
  const file = path.join(process.cwd(), "data", "recordings", `${id}.webm`);
  const size = await stat(file).then((s) => s.size).catch(() => 0);
  if (!size) return Response.json({ error: "No recording for this interview." }, { status: 404 });

  const download = new URL(request.url).searchParams.get("download") === "1";
  const headers: Record<string, string> = { "Content-Type": "video/webm", "Accept-Ranges": "bytes", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (download) headers["Content-Disposition"] = `attachment; filename="interview-${id}.webm"`;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, { headers: { ...headers, "Content-Length": String(size) } });
}
