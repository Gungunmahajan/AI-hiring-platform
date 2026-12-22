"use server";
// The demo interview: anyone who has the access code (DEMO_ACCESS_CODE) gets a sample interview room, without applying.
import { timingSafeEqual } from "node:crypto";
import { getJob } from "@/lib/jobs";
import { createInterview } from "@/lib/interviewStore";

let fails: number[] = []; // timestamps of wrong codes: after 8 in a minute, wait before trying again

export async function startDemo(code: string, name: string, survey = false): Promise<{ ok: true; roomUrl: string; id: string; roomCode: string } | { ok: false; error: string }> {
  const open = process.env.DEMO_OPEN === "1"; // DEMO_OPEN=1 lets anyone with the link in, no code (for a trusted demo only)
  if (!open) {
    const secret = (process.env.DEMO_ACCESS_CODE ?? "").trim();
    if (!secret) return { ok: false, error: "The demo is not switched on yet." };
    const now = Date.now();
    fails = fails.filter((t) => now - t < 60_000);
    if (fails.length >= 8) return { ok: false, error: "Too many wrong codes. Please wait a minute and try again." };
    const a = Buffer.from(code.trim());
    const b = Buffer.from(secret);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      fails.push(now);
      return { ok: false, error: "That access code is not right." };
    }
  }
  const job = getJob("ai-engineer");
  if (!job) return { ok: false, error: "The demo job is not available." };
  const iv = await createInterview({
    jobId: job.id,
    jobTitle: job.title,
    candidateName: name.trim().slice(0, 80) || "Demo Candidate",
    candidateEmail: "demo@example.com",
    scheduledAt: new Date().toISOString(),
    durationMin: 30,
    status: "scheduled",
    ...(survey ? { survey: true } : {}),
    ...(process.env.NODE_ENV !== "production" ? { accessCode: "123456" } : {}), // local testing: the room code is always 123456 (production keeps a random one)
    questions: [],
    currentIndex: 0,
    answers: [],
    events: [],
    warnings: 0,
  });
  if (!iv) return { ok: false, error: "Could not start the demo. Please try again." };
  return { ok: true, roomUrl: survey ? `/interview/survey/${iv.id}` : `/interview/room/${iv.id}`, id: iv.id, roomCode: iv.accessCode }; // the room asks for this 6-digit code; the demo fills it in
}
