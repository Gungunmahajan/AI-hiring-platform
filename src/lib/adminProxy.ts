// Shared by the /api/admin/* routes: checks the recruiter session, turns `job_id` into the job details the service
// stores, and forwards the call server-to-server with the internal key.
import { requireAdmin } from "./adminAuth";
import { getJob } from "./jobs";
import { InterviewServiceError, serviceFetch, serviceMessage } from "./interviewService";
import { json } from "./interviewServer";

type Method = "GET" | "POST" | "PUT" | "DELETE";

export async function adminProxy(request: Request, method: Method, path: string, opts: { withJob?: boolean } = {}) {
  const denied = await requireAdmin();
  if (denied) return denied;
  let body: Record<string, unknown> | undefined;
  if (method === "POST" || method === "PUT") {
    if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Bad request." }, 400);
    body = (await request.json().catch(() => null)) as Record<string, unknown> | null ?? undefined;
    if (!body || typeof body !== "object") return json({ error: "Invalid request body." }, 400);
    if (opts.withJob) {
      const { job_id, ...rest } = body as { job_id?: string | null } & Record<string, unknown>;
      body = rest;
      if (job_id) {
        const job = getJob(job_id);
        if (!job) return json({ error: "Unknown job role." }, 400);
        body.job = {
          id: job.id,
          title: job.title,
          team: job.team,
          summary: job.summary,
          responsibilities: job.responsibilities,
          required_skills: job.requiredSkills,
          preferred_skills: job.preferredSkills,
          experience_min: job.experience.min,
          experience_max: job.experience.max,
        };
      } else {
        body.job = null;
      }
    }
  }
  try {
    const r = await serviceFetch<Record<string, unknown>>(method, path, body);
    if (!r.ok) return json({ error: serviceMessage(r.data, "The request failed."), code: r.data.code }, r.status >= 500 ? 502 : r.status);
    return json(r.data);
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: "The scheduling service is unavailable." }, 503);
    throw e;
  }
}
