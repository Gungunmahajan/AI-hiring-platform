"use server";

import { contactDetails } from "@/lib/extract";
import { createIntakeApplication } from "@/lib/intake";
import { matchResume } from "@/lib/matcher";
import { listPositions } from "@/lib/positions";
import { extractResumeText, RESUME_MAX_BYTES } from "@/lib/resumeText";

export type ReadResult =
  | { ok: true; name: string; email: string; phone: string; position: string; positions: string[] }
  | { ok: false; error: string };

// Step 1 of the apply form: read the uploaded resume, fill name / email / phone from it, and pick the open position
// it matches best (HR positions, scored with each one's HR input). Nothing is saved here.
export async function readResume(form: FormData): Promise<ReadResult> {
  const file = form.get("resume");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Please upload your resume." };
  if (file.size > RESUME_MAX_BYTES) return { ok: false, error: "The resume is larger than 5 MB." };
  let text: string;
  try {
    text = await extractResumeText(file);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "We couldn't read this resume." };
  }
  if (text.trim().length < 40) return { ok: false, error: "We couldn't read enough text from this resume. Please upload a text-based PDF or DOCX." };
  const details = contactDetails(text);
  const open = await listPositions();
  let best = "";
  let bestScore = -1;
  for (const p of open) {
    const m = matchResume(
      text,
      { summary: p.summary, responsibilities: p.responsibilities, requiredSkills: p.requiredSkills, preferredSkills: p.preferredSkills, experienceMin: 0, experienceMax: 3 },
      p.config,
    );
    if (m.score100 > bestScore) [best, bestScore] = [p.title, m.score100];
  }
  return { ok: true, ...details, position: best, positions: open.map((p) => p.title) };
}

export type SubmitResult = { ok: true; ref: string } | { ok: false; error: string };

// Step 2: the (checked) details + resume → screened against the position's JD and HR input → success page.
export async function submitApplication(form: FormData): Promise<SubmitResult> {
  const s = (k: string) => String(form.get(k) ?? "");
  const file = form.get("resume");
  const r = await createIntakeApplication({
    position: s("position"),
    // a candidate-written role: its title and JD text are screened against (skills are read from the text)
    job: s("job_title") ? { title: s("job_title"), description: s("job_description"), experienceMin: 0, experienceMax: 3 } : {},
    candidate: { name: s("name"), email: s("email"), phone: s("phone") },
    resumeFile: file instanceof File ? file : null,
  });
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, ref: r.ref };
}
