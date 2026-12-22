import { json } from "@/lib/interviewServer";
import { InterviewServiceError, serviceFetch, serviceMessage } from "@/lib/interviewService";
import { loadApplication } from "@/lib/application";

type Booking = {
  interview_id: string; starts_at: string; ends_at: string; duration_minutes: number; timezone: string;
  candidate_email: string; email_status: string; join_url?: string; rescheduled_count?: number;
};

function joinPath(url?: string) {
  try {
    return url ? new URL(url).pathname : null;
  } catch {
    return null;
  }
}

// POST /api/applications/:ref/reschedule  { startsAt: ISO instant, timezone: IANA }
// Moves the candidate's upcoming interview to a new time. Allowed once only (the service enforces it too).
export async function POST(request: Request, ctx: RouteContext<"/api/applications/[ref]/reschedule">) {
  const { ref } = await ctx.params;
  const body = (await request.json().catch(() => null)) as { startsAt?: unknown; timezone?: unknown } | null;
  const at = new Date(typeof body?.startsAt === "string" ? body.startsAt : "");
  const timezone = typeof body?.timezone === "string" ? body.timezone.slice(0, 64) : "";
  if (Number.isNaN(at.getTime())) return json({ error: "Please pick a date and time." }, 400);
  if (!timezone) return json({ error: "We couldn't detect your time zone." }, 400);

  const app = await loadApplication(ref);
  if (!app.ok) return json({ error: app.error }, app.status);
  const current = app.view.booking;
  if (!current) return json({ error: "There is no booked interview to change." }, 404);
  if (current.status !== "scheduled") return json({ error: "Only upcoming interviews can be rescheduled.", code: "not_reschedulable" }, 409);
  if (current.rescheduledCount >= 1) return json({ error: "You have already rescheduled this interview once. It can't be changed again.", code: "reschedule_limit" }, 409);

  try {
    const r = await serviceFetch<Booking>("POST", `/api/scheduling/bookings/${encodeURIComponent(current.interviewId)}/reschedule`, {
      starts_at: at.toISOString(),
      timezone,
    }, 45_000);
    if (!r.ok) {
      const status = r.status === 422 ? 400 : r.status >= 500 ? 502 : r.status;
      return json({ error: serviceMessage(r.data, "Couldn't change the interview time. Please try again."), code: r.data.code }, status);
    }
    const b = r.data;
    return json({
      startsAt: b.starts_at, endsAt: b.ends_at, durationMin: b.duration_minutes, timezone: b.timezone,
      email: b.candidate_email, emailSent: b.email_status === "sent", joinPath: joinPath(b.join_url), rescheduledCount: b.rescheduled_count ?? 1,
    }, 200);
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: "Scheduling is temporarily unavailable. Your interview time was not changed. Please try again in a few minutes." }, 503);
    throw e;
  }
}
