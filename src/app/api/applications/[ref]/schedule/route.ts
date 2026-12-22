import { jobPayload, resolveJob } from "@/lib/jobStore";
import { messageFor } from "@/lib/intake";
import { json } from "@/lib/interviewServer";
import { InterviewServiceError, serviceFetch, serviceMessage } from "@/lib/interviewService";
import { loadApplication } from "@/lib/application";

type Booking = {
  interview_id: string; starts_at: string; ends_at: string; duration_minutes: number; timezone: string;
  candidate_email: string; email_status: string; join_url?: string;
};

// The service builds the link from its own public URL; the page only needs the path (same origin as this site).
function joinPath(url?: string) {
  try {
    return url ? new URL(url).pathname : null;
  } catch {
    return null;
  }
}

// POST /api/applications/:ref/schedule  { startsAt: ISO instant, timezone: IANA }
// Books the AI interview for the stored application. Who is booking and for which job comes from the application;
// the service checks the slot again (blocked/past/taken) and refuses a second booking.
export async function POST(request: Request, ctx: RouteContext<"/api/applications/[ref]/schedule">) {
  const { ref } = await ctx.params;
  const body = (await request.json().catch(() => null)) as { startsAt?: unknown; timezone?: unknown; instant?: unknown } | null;
  const instant = body?.instant === true; // "Join now": the interview starts immediately
  const at = instant ? new Date() : new Date(typeof body?.startsAt === "string" ? body.startsAt : "");
  const timezone = typeof body?.timezone === "string" ? body.timezone.slice(0, 64) : "";
  if (Number.isNaN(at.getTime())) return json({ error: "Please pick a date and time." }, 400);
  if (!timezone) return json({ error: "We couldn't detect your time zone." }, 400);

  const app = await loadApplication(ref);
  if (!app.ok) return json({ error: app.error }, app.status);
  if (!app.view.eligible) return json({ error: messageFor(app.view.screening.decision === "not_matched" ? "not_matched" : "hr_review"), code: "not_eligible" }, 403);
  if (app.view.booking) return json({ error: "You already have this interview round booked.", code: "already_booked" }, 409);
  const job = await resolveJob(app.view.job.id);
  if (!job) return json({ error: "This job is no longer open." }, 404);

  try {
    const r = await serviceFetch<Booking>("POST", "/api/scheduling/bookings", {
      application_id: app.id,
      job: jobPayload(job),
      starts_at: at.toISOString(),
      timezone,
      round: app.view.round,
      instant,
    }, 45_000);
    if (!r.ok) {
      const status = r.status === 422 ? 400 : r.status >= 500 ? 502 : r.status;
      return json({ error: serviceMessage(r.data, "Couldn't book the interview. Please try again."), code: r.data.code }, status);
    }
    const b = r.data;
    return json({
      startsAt: b.starts_at, endsAt: b.ends_at, durationMin: b.duration_minutes, timezone: b.timezone,
      email: b.candidate_email, emailSent: b.email_status === "sent", joinPath: joinPath(b.join_url),
    }, 201);
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: "Scheduling is temporarily unavailable. Your interview was not booked — please try again in a few minutes." }, 503);
    throw e;
  }
}
