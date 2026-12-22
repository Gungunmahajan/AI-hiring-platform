import { getJob } from "@/lib/jobs";
import { jobPayload } from "@/lib/jobStore";
import { json } from "@/lib/interviewServer";
import { InterviewServiceError, serviceFetch, serviceMessage } from "@/lib/interviewService";
import { extractResumeText, RESUME_MAX_BYTES } from "@/lib/resumeText";
import { screenResume, SAMPLE_RESUMES } from "@/lib/screening";
import { signApplicationRef } from "@/lib/applicationRef";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type StoredApplication = { id: string };

// POST /api/applications  (multipart: jobId, name, email, phone, resume file | sample=strong|weak)
// Submits the application: the resume is screened again here on the server (the score is never taken from the browser),
// the application is stored once per candidate + job, and a signed reference for the scheduling page is returned.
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
  if (!job) return json({ error: "Job not found." }, 404);
  if (name.length < 2) return json({ error: "Please enter your full name." }, 400);
  if (!EMAIL.test(email)) return json({ error: "Please enter a valid email." }, 400);

  let text: string;
  let filename: string;
  let content: Buffer;
  const sample = str("sample");
  if (sample === "strong" || sample === "weak") {
    text = SAMPLE_RESUMES[sample];
    filename = "sample-resume.txt";
    content = Buffer.from(text);
  } else {
    const file = form.get("resume");
    if (!(file instanceof File) || file.size === 0) return json({ error: "Please upload your resume first." }, 400);
    if (file.size > RESUME_MAX_BYTES) return json({ error: "Your resume is larger than 5 MB." }, 400);
    try {
      text = await extractResumeText(file);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : "We couldn't read this resume." }, 400);
    }
    filename = file.name;
    content = Buffer.from(await file.arrayBuffer());
  }
  if (text.trim().length < 40) return json({ error: "We couldn't read text from this resume. Please upload a text-based PDF or DOCX." }, 422);

  const screening = screenResume(text, job);
  const decision = screening.decision === "hr_review" ? "review" : screening.decision;

  try {
    const r = await serviceFetch<StoredApplication>("POST", "/api/applications", {
      job: jobPayload(job),
      name,
      email,
      phone: phone || null,
      score: Math.round(screening.score),
      decision,
      resume: { filename, content_base64: content.toString("base64"), text },
    }, 45_000);
    if (!r.ok) return json({ error: serviceMessage(r.data, "Couldn't submit your application. Please try again.") }, r.status === 422 ? 400 : r.status >= 500 ? 502 : r.status);
    return json({ ref: signApplicationRef(r.data.id), score: Math.round(screening.score), decision: screening.decision }, 201);
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: "Applications are temporarily unavailable. Please try again in a few minutes." }, 503);
    throw e;
  }
}
