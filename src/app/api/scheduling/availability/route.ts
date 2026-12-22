import { connection } from "next/server";
import { json } from "@/lib/interviewServer";
import { InterviewServiceError, serviceFetch, serviceMessage } from "@/lib/interviewService";

// GET /api/scheduling/availability?jobId=<job> → the role's interview setup (duration, time zone, weekly hours) or { open: false }
export async function GET(request: Request) {
  await connection();
  const jobId = new URL(request.url).searchParams.get("jobId");
  const q = new URLSearchParams(jobId ? { job_id: jobId } : {});
  try {
    const r = await serviceFetch<{ open: boolean; availability?: Record<string, unknown> }>("GET", `/api/scheduling/availability?${q}`);
    if (!r.ok) return json({ error: serviceMessage(r.data, "Couldn't load availability.") }, r.status === 400 ? 400 : 502);
    return json(r.data);
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: "Scheduling is temporarily unavailable. Please try again in a few minutes." }, 503);
    throw e;
  }
}
