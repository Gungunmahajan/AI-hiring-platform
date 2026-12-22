import { connection } from "next/server";
import { json } from "@/lib/interviewServer";
import { loadApplication } from "@/lib/application";

// GET /api/applications/:ref → the application behind a signed reference (job details, screening, booking if any)
export async function GET(_request: Request, ctx: RouteContext<"/api/applications/[ref]">) {
  await connection();
  const { ref } = await ctx.params;
  const r = await loadApplication(ref);
  return r.ok ? json(r.view) : json({ error: r.error }, r.status);
}
