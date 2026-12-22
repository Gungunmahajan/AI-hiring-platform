// HR: opens the resume a candidate uploaded, straight from the database (?text=1 for the extracted text).
import { requireAdmin } from "@/lib/adminAuth";
import { hrScope } from "@/lib/hrAuth";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!/^[0-9a-f]{32}$/.test(id)) return Response.json({ error: "Not found" }, { status: 404 });
  const url = process.env.INTERVIEW_SERVICE_URL?.replace(/\/$/, "");
  const key = process.env.INTERVIEW_SERVICE_KEY;
  if (!url || !key) return Response.json({ error: "The interview service is not configured." }, { status: 503 });
  const q = new URL(request.url).searchParams;
  const text = q.get("text") === "1";
  const scope = await hrScope();
  const own = scope && !scope.admin ? `${text ? "&" : "?"}company_id=${encodeURIComponent(scope.companyId)}` : "";
  const res = await fetch(`${url}/api/applications/${id}/resume${text ? "?as_text=true" : ""}${own}`, { headers: { "X-Internal-Key": key }, cache: "no-store" }).catch(() => null);
  if (!res) return Response.json({ error: "The interview service is unreachable." }, { status: 502 });
  if (!res.ok) return Response.json({ error: "No resume stored for this applicant." }, { status: res.status });
  const headers = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  for (const h of ["content-type", "content-disposition"]) { const v = res.headers.get(h); if (v) headers.set(h, v); }
  if (q.get("download") === "1") headers.set("content-disposition", (headers.get("content-disposition") ?? "attachment").replace(/^inline/, "attachment"));
  return new Response(res.body, { headers });
}
