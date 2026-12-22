// File-backed store for scheduled AI interviews (data/interviews.json).
// Swap for PostgreSQL later — keep the same functions.
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import type { Interview, InterviewRound } from "./interviewTypes";

const DATA_DIR = path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "interviews.json");

let lock: Promise<unknown> = Promise.resolve();

async function readAll(): Promise<Interview[]> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as Interview[];
  } catch {
    return [];
  }
}

async function writeAll(list: Interview[]) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = FILE + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(list, null, 2));
  await fs.rename(tmp, FILE);
}

/** Serialises read-modify-write so concurrent requests don't clobber each other. */
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = lock.then(fn, fn);
  lock = run.catch(() => undefined);
  return run;
}

export async function listInterviews(): Promise<Interview[]> {
  const all = await readAll();
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getInterview(id: string): Promise<Interview | undefined> {
  return (await readAll()).find((i) => i.id === id);
}

export async function createInterview(
  data: Omit<Interview, "id" | "createdAt" | "accessCode"> & { accessCode?: string }, // accessCode: only the local demo sets one
  /** Checked inside the write lock; return true to refuse (e.g. the slot was just taken). */
  reject?: (all: Interview[]) => boolean,
): Promise<Interview | null> {
  return withLock(async () => {
    const all = await readAll();
    if (reject?.(all)) return null;
    const interview: Interview = {
      ...data,
      id: crypto.randomBytes(9).toString("base64url"),
      accessCode: data.accessCode ?? crypto.randomInt(100000, 999999).toString(),
      createdAt: new Date().toISOString(),
    };
    all.push(interview);
    await writeAll(all);
    return interview;
  });
}

/**
 * Room record for an interview booked in the scheduling service (same id). Created on the first valid join and kept in
 * sync with the booking (reschedules change the time) until the interview starts.
 */
export async function ensureBookedInterview(b: {
  id: string;
  jobId: string;
  jobTitle: string;
  candidateName: string;
  candidateEmail: string;
  scheduledAt: string;
  durationMin: number;
  round?: InterviewRound;
}): Promise<Interview> {
  return withLock(async () => {
    const all = await readAll();
    let iv = all.find((i) => i.id === b.id);
    if (!iv) {
      iv = {
        id: b.id,
        accessCode: crypto.randomBytes(16).toString("hex"), // never shown: booked interviews join by link token only
        jobId: b.jobId,
        jobTitle: b.jobTitle,
        candidateName: b.candidateName,
        candidateEmail: b.candidateEmail,
        scheduledAt: b.scheduledAt,
        durationMin: b.durationMin,
        status: "scheduled",
        createdAt: new Date().toISOString(),
        questions: [],
        currentIndex: 0,
        answers: [],
        events: [],
        warnings: 0,
        fromBooking: true,
        round: b.round ?? "technical",
      };
      all.push(iv);
    } else if (iv.status === "scheduled") {
      iv.scheduledAt = b.scheduledAt;
      iv.durationMin = b.durationMin;
      iv.candidateName = b.candidateName;
      iv.jobTitle = b.jobTitle;
      iv.round = b.round ?? iv.round ?? "technical";
    }
    await writeAll(all);
    return iv;
  });
}

/** Atomically mutate one interview. Return value of fn is passed through. */
export async function updateInterview<T>(id: string, fn: (i: Interview) => T | Promise<T>): Promise<{ interview: Interview; result: T } | undefined> {
  return withLock(async () => {
    const all = await readAll();
    const idx = all.findIndex((i) => i.id === id);
    if (idx < 0) return undefined;
    const result = await fn(all[idx]);
    await writeAll(all);
    return { interview: all[idx], result };
  });
}

export function newSessionToken() {
  return crypto.randomBytes(24).toString("base64url");
}
