import { getJob } from "@/lib/jobs";
import { listInterviews } from "@/lib/interviewStore";
import { json } from "@/lib/interviewServer";
import { InterviewServiceError, serviceFetch, serviceMessage } from "@/lib/interviewService";
import { extractResumeText, RESUME_MAX_BYTES } from "@/lib/resumeText";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Booking = {
  interview_id: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  timezone: string;
  job_title: string;
  candidate_name: string;
  candidate_email: string;
  email_status: "sent" | "retrying" | "pending" | "failed";
};

// POST /api/interviews  (multipart: jobId, name, email, phone?, timezone, scheduledAt, resume?)
// → books an AI interview in the interview service (PostgreSQL), which emails the joining link.
export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const job = getJob(str("jobId"));
  const name = str("name").slice(0, 80);
  const email = str("email").toLowerCase().slice(0, 120);
  const phone = str("phone").slice(0, 32);
  const timezone = str("timezone").slice(0, 64);
  const at = new Date(str("scheduledAt"));

  if (!job) return json({ error: "Please choose a job." }, 400);
  if (name.length < 2) return json({ error: "Please enter your full name." }, 400);
  if (!EMAIL.test(email)) return json({ error: "Please enter a valid email." }, 400);
  if (!timezone) return json({ error: "Please choose your time zone." }, 400);
  if (Number.isNaN(at.getTime())) return json({ error: "Please pick a date and time." }, 400);

  let resume: { filename: string; content_base64: string; text: string } | undefined;
  const file = form.get("resume");
  if (file instanceof File && file.size > 0) {
    if (file.size > RESUME_MAX_BYTES) return json({ error: "Your resume is larger than 5 MB.", code: "invalid_resume" }, 400);
    let text: string;
    try {
      text = await extractResumeText(file);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : "We couldn't read this resume.", code: "invalid_resume" }, 400);
    }
    if (text.trim().length < 40) {
      return json({ error: "We couldn't read text from this resume (it may be a scanned image). Please upload a text-based PDF or DOCX.", code: "invalid_resume" }, 400);
    }
    resume = { filename: file.name, content_base64: Buffer.from(await file.arrayBuffer()).toString("base64"), text };
  }

  try {
    const r = await serviceFetch<Booking>("POST", "/api/scheduling/bookings", {
      job: {
        id: job.id,
        title: job.title,
        team: job.team,
        summary: job.summary,
        responsibilities: job.responsibilities,
        required_skills: job.requiredSkills,
        preferred_skills: job.preferredSkills,
        experience_min: job.experience.min,
        experience_max: job.experience.max,
      },
      name,
      email,
      phone: phone || null,
      starts_at: at.toISOString(),
      timezone,
      resume: resume ?? null,
    }, 45_000);
    if (!r.ok) {
      const status = r.status === 422 ? 400 : r.status >= 500 ? 502 : r.status;
      return json({ error: serviceMessage(r.data, "Couldn't book the interview. Please try again."), code: r.data.code }, status);
    }
    const b = r.data;
    // Only booking facts go back to the browser. The joining link travels by email only.
    return json(
      {
        id: b.interview_id,
        scheduledAt: b.starts_at,
        endsAt: b.ends_at,
        durationMin: b.duration_minutes,
        timezone: b.timezone,
        jobTitle: b.job_title,
        name: b.candidate_name,
        email: b.candidate_email,
        emailStatus: b.email_status,
      },
      201,
    );
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: "Scheduling is temporarily unavailable. Your interview was not booked — please try again in a few minutes." }, 503);
    throw e;
  }
}

// GET /api/interviews → HR list of interview rooms (add HR auth before production)
export async function GET() {
  const list = await listInterviews();
  return json(
    list.map((i) => ({
      id: i.id,
      jobTitle: i.jobTitle,
      candidateName: i.candidateName,
      candidateEmail: i.candidateEmail,
      scheduledAt: i.scheduledAt,
      status: i.status,
      warnings: i.warnings,
      overall: i.report?.overall,
      integrity: i.report?.integrity,
      recommendation: i.report?.recommendation,
    })),
  );
}
