// Server-only. Gets the interview ready while the candidate is still reading the guidelines and checking their devices:
// the questions are written and the interviewer's greeting is turned into speech in the background, so "Join interview"
// does not have to wait for them. Anything prepared is used once, and only if it is recent.
import { createHash } from "node:crypto";
import type { InterviewRound } from "./interviewTypes";
import { generateQuestions } from "@/lib/interviewAI";
import { greeting } from "@/lib/interviewTypes";
import { getPosition } from "@/lib/positions";
import { resolveJob } from "@/lib/jobStore";
import { prepareSpeech } from "@/lib/tts";

type Generated = Awaited<ReturnType<typeof generateQuestions>>;
type Entry = { at: number; key: string; promise: Promise<{ gen: Generated; fp: string } | null> };

const g = globalThis as unknown as { __prepared?: Map<string, Entry> };
const store = (g.__prepared ??= new Map<string, Entry>());
const MAX_AGE_MS = 25 * 60_000;

/** Fingerprint of everything HR can change that decides the questions (their question blocks and settings, and the JD). */
export function questionFingerprint(job: unknown, config: unknown) {
  return createHash("sha1").update(JSON.stringify([job, config])).digest("hex");
}

export function prepareInterview(iv: { id: string; jobId: string; candidateName: string; round?: InterviewRound; durationMin: number }) {
  const key = `${iv.jobId}|${iv.round ?? "technical"}|${iv.durationMin}|${iv.candidateName}`;
  const old = store.get(iv.id);
  if (old && old.key === key && Date.now() - old.at < MAX_AGE_MS) return;
  prepareSpeech(greeting(iv.candidateName.split(" ")[0] ?? ""));
  const promise = (async () => {
    const job = await resolveJob(iv.jobId);
    if (!job) return null;
    const position = await getPosition(iv.jobId);
    return { gen: await generateQuestions(job, iv.candidateName, iv.round ?? "technical", position?.config, iv.durationMin), fp: questionFingerprint(job, position?.config) };
  })().catch(() => null);
  store.set(iv.id, { at: Date.now(), key, promise });
}

/** The prepared questions for this interview if they are ready for the same settings AND HR has not changed the questions or JD since, else null (the caller then writes them itself from HR's current version). */
export async function takePrepared(iv: { id: string; jobId: string; candidateName: string; round?: InterviewRound; durationMin: number }, currentFp: string): Promise<Generated | null> {
  const e = store.get(iv.id);
  store.delete(iv.id);
  if (!e || Date.now() - e.at > MAX_AGE_MS) return null;
  if (e.key !== `${iv.jobId}|${iv.round ?? "technical"}|${iv.durationMin}|${iv.candidateName}`) return null;
  const r = await e.promise;
  return r && r.fp === currentFp ? r.gen : null;
}
