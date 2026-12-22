import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { signApplicationRef } from "@/lib/applicationRef";
import { serviceFetch } from "@/lib/interviewService";

// "Reschedule interview" button in the confirmation email: /interview/reschedule/<interview id>?s=<signature>.
// The signature is made by the interview service with the shared key; if it is valid we open the candidate's
// booking page with the "choose a new time" step already open. (The service still allows only one reschedule.)
export async function GET(request: Request, ctx: RouteContext<"/interview/reschedule/[id]">) {
  const { id } = await ctx.params;
  const sig = new URL(request.url).searchParams.get("s") ?? "";
  const key = process.env.INTERVIEW_SERVICE_KEY ?? "";
  const expected = createHmac("sha256", key).update(`reschedule:${id}`).digest("hex").slice(0, 40);
  const ok = key && sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  const fail = () => new NextResponse("This reschedule link is not valid. Please use the latest email you received.", { status: 400 });
  if (!ok) return fail();
  try {
    const r = await serviceFetch<{ application_id?: string }>("GET", `/api/scheduling/bookings/${encodeURIComponent(id)}/application`);
    if (!r.ok || !r.data.application_id) return fail();
    return NextResponse.redirect(new URL(`/interview/schedule/${signApplicationRef(r.data.application_id)}?change=1`, request.url));
  } catch {
    return fail();
  }
}
