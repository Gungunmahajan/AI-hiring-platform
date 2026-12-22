import { connection } from "next/server";
import { json } from "@/lib/interviewServer";
import { InterviewServiceError, serviceFetch, serviceMessage } from "@/lib/interviewService";

type Slots = { open: boolean; timezone: string | null; duration_minutes: number; bookable_from: string; bookable_until: string; slots: { starts_at: string; duration_minutes: number }[] };

// GET /api/scheduling/available-slots?jobId=<job>&from=<ISO>&to=<ISO> → free, recruiter-approved start times in that range
export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  const q = new URLSearchParams();
  for (const [from, to] of [["jobId", "job_id"], ["from", "from"], ["to", "to"]] as const) {
    const v = url.searchParams.get(from);
    if (v) q.set(to, v);
  }
  try {
    const r = await serviceFetch<Slots>("GET", `/api/scheduling/available-slots?${q}`);
    if (!r.ok) return json({ error: serviceMessage(r.data, "Couldn't load available times.") }, r.status === 400 ? 400 : 502);
    return json({
      open: r.data.open,
      timezone: r.data.timezone,
      durationMin: r.data.duration_minutes,
      bookableFrom: r.data.bookable_from,
      bookableUntil: r.data.bookable_until,
      slots: r.data.slots.map((s) => s.starts_at),
    });
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: "Scheduling is temporarily unavailable. Please try again in a few minutes." }, 503);
    throw e;
  }
}
