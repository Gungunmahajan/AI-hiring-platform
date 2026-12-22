import { getJob } from "@/lib/jobs";
import { screenResume, SAMPLE_RESUMES } from "@/lib/screening";
import { extractResumeText, RESUME_MAX_BYTES } from "@/lib/resumeText";


// POST /api/screen  (multipart: jobId + resume file | sample=strong|weak)
export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const job = getJob(String(form.get("jobId") ?? ""));
    if (!job) return Response.json({ error: "Job not found." }, { status: 404 });

    let text: string;
    const sample = form.get("sample");
    if (sample === "strong" || sample === "weak") {
      text = SAMPLE_RESUMES[sample];
    } else {
      const file = form.get("resume");
      if (!(file instanceof File)) return Response.json({ error: "Resume file is required." }, { status: 400 });
      if (file.size > RESUME_MAX_BYTES) return Response.json({ error: "File is larger than 5 MB." }, { status: 400 });
      text = await extractResumeText(file);
    }

    if (text.trim().length < 40) {
      return Response.json(
        { error: "We couldn't read text from this resume (it may be a scanned image). Please upload a text-based PDF or DOCX." },
        { status: 422 },
      );
    }

    return Response.json(screenResume(text, job));
  } catch (e) {
    const message = e instanceof Error ? e.message : "Screening failed.";
    return Response.json({ error: message }, { status: 400 });
  }
}
