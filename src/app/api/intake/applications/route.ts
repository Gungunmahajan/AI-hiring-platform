import { timingSafeEqual } from "node:crypto";
import { json } from "@/lib/interviewServer";
import { createIntakeApplication, type IntakeInput } from "@/lib/intake";

function keyOk(request: Request): boolean | null {
  const expected = process.env.INTAKE_API_KEY;
  if (!expected || expected.length < 16) return null; // intake not enabled
  const given = request.headers.get("x-api-key") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * POST /api/intake/applications   (server-to-server, header  X-Api-Key: <INTAKE_API_KEY>)
 *
 * Any job form calls this when a candidate applies. JSON:
 *   { "job": { "id", "title", "company", "location", "employmentType", "description",
 *              "responsibilities": [], "requiredSkills": [], "preferredSkills": [], "experienceMin", "experienceMax" },
 *     "candidate": { "name", "email", "phone" },
 *     "resumeText": "..." }
 * or multipart/form-data with a "payload" field holding that JSON (without resumeText) plus a "resume" file.
 *
 * The resume is screened against the job description. Response: { ref, decision, score, eligible, message, scheduleUrl }.
 * Every applicant gets a scheduleUrl; decision and score are for the hiring team (shown on /hr/applicants).
 */
export async function POST(request: Request) {
  const ok = keyOk(request);
  if (ok === null) return json({ error: "Intake is not enabled on this server (INTAKE_API_KEY is not set)." }, 503);
  if (!ok) return json({ error: "Invalid API key." }, 401);

  let input: IntakeInput;
  try {
    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await request.formData();
      const payload = JSON.parse(String(form.get("payload") ?? "{}")) as IntakeInput;
      const file = form.get("resume");
      input = { ...payload, resumeFile: file instanceof File ? file : null };
    } else {
      input = (await request.json()) as IntakeInput;
    }
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  const r = await createIntakeApplication(input);
  if (!r.ok) return json({ error: r.error }, r.status);
  const origin = new URL(request.url).origin;
  return json(
    {
      ref: r.ref,
      decision: r.decision,
      score: r.score,
      eligible: r.eligible,
      message: r.message,
      reasons: r.reasons,
      scheduleUrl: r.eligible ? `${origin}/interview/schedule/${r.ref}` : null,
    },
    201,
  );
}
