import { getJob } from "@/lib/jobs";
import { createInterview } from "@/lib/interviewStore";
import { json } from "@/lib/interviewServer";

// DEVELOPMENT ONLY: POST /api/dev/interviews { jobId?, name?, email? } → an interview that can be joined right now.
// Lets you test the room and LiveKit without waiting for a bookable slot. Returns 404 in production builds.
export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") return json({ error: "Not found." }, 404);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const job = getJob(String(body.jobId ?? "ai-engineer"));
  if (!job) return json({ error: "Unknown jobId." }, 400);
  const iv = await createInterview({
    jobId: job.id,
    jobTitle: job.title,
    candidateName: String(body.name ?? "Test Candidate").slice(0, 80),
    candidateEmail: String(body.email ?? "test.candidate@example.com").slice(0, 120),
    scheduledAt: new Date().toISOString(),
    durationMin: 30,
    status: "scheduled",
    questions: [],
    currentIndex: 0,
    answers: [],
    events: [],
    warnings: 0,
  });
  if (!iv) return json({ error: "Could not create interview." }, 500);
  return json({ id: iv.id, accessCode: iv.accessCode, roomUrl: `/interview/room/${iv.id}`, watchUrl: `/hr/interviews/${iv.id}/live` }, 201);
}
