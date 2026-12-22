// Server-only helpers that turn the signed-in HR scope into "which jobs / interviews may I see".
import { hrScope } from "./hrAuth";
import { listPositions } from "./positions";
import type { Interview } from "./interviewTypes";

/** Job ids the signed-in HR may see (null = platform admin, sees all). Empty set when not signed in. */
export async function visibleJobIds(): Promise<Set<string> | null> {
  const s = await hrScope();
  if (!s) return new Set();
  if (s.admin) return null;
  return new Set((await listPositions(true, s.companyId)).map((p) => p.id));
}

export async function filterInterviews<T extends Pick<Interview, "jobId">>(list: T[]): Promise<T[]> {
  const ids = await visibleJobIds();
  return ids ? list.filter((i) => ids.has(i.jobId)) : list;
}

/** True when the signed-in HR may open this interview. */
export async function canOpenInterview(iv: Pick<Interview, "jobId">): Promise<boolean> {
  const ids = await visibleJobIds();
  return ids === null || ids.has(iv.jobId);
}
