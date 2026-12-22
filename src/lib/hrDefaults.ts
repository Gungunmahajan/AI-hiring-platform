import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_CONFIG, normalizeConfig, type HrConfig } from "./hrConfig";

// A company's default criteria: resume screening, Round 1 and Round 2 (plus the question settings).
// HR sets them once on /hr/defaults; every NEW job starts with them, and HR can still change them per job.
// Kept in data/hr-defaults/<company>.json (the platform admin, who has no company, uses "all.json").

export type HrDefaults = Pick<HrConfig, "screening" | "nextInterview" | "defaultLevel" | "defaultMinScore" | "defaultSeconds" | "defaultWeight" | "interviewLanguage" | "timezone" | "slotMinutes"> & {
  technical: Pick<HrConfig["rounds"]["technical"], "mode" | "bookWithinDays" | "nextDelayDays" | "passMark" | "nextRound">;
  hr: Pick<HrConfig["rounds"]["hr"], "enabled" | "mode" | "bookWithinDays" | "resultDelayDays" | "passMark">;
};

const dir = path.join(process.cwd(), "data", "hr-defaults");
const file = (companyId: string | null) => path.join(dir, `${(companyId ?? "all").replace(/[^a-zA-Z0-9_-]/g, "_")}.json`);

/** The built-in defaults (what a company gets before it sets its own). */
export function builtInDefaults(): HrDefaults {
  return fromConfig(DEFAULT_CONFIG);
}

function fromConfig(c: HrConfig): HrDefaults {
  const t = c.rounds.technical;
  const h = c.rounds.hr;
  return {
    screening: c.screening,
    nextInterview: c.nextInterview,
    defaultLevel: c.defaultLevel,
    defaultMinScore: c.defaultMinScore,
    defaultSeconds: c.defaultSeconds,
    defaultWeight: c.defaultWeight,
    interviewLanguage: c.interviewLanguage,
    timezone: c.timezone,
    slotMinutes: c.slotMinutes,
    technical: { mode: t.mode, bookWithinDays: t.bookWithinDays, nextDelayDays: t.nextDelayDays, passMark: t.passMark, nextRound: t.nextRound },
    hr: { enabled: h.enabled !== false, mode: h.mode, bookWithinDays: h.bookWithinDays, resultDelayDays: h.resultDelayDays, passMark: h.passMark },
  };
}

/** Whatever was typed or stored, made valid (numbers clamped, choices checked) by the normal config checker. */
function clean(raw: Partial<HrDefaults>): HrDefaults {
  const c = normalizeConfig({
    screening: raw.screening,
    nextInterview: raw.nextInterview,
    defaultLevel: raw.defaultLevel,
    defaultMinScore: raw.defaultMinScore,
    defaultSeconds: raw.defaultSeconds,
    defaultWeight: raw.defaultWeight,
    interviewLanguage: raw.interviewLanguage,
    timezone: raw.timezone,
    slotMinutes: raw.slotMinutes,
    rounds: { technical: raw.technical, hr: raw.hr },
  });
  return fromConfig(c);
}

export async function getDefaults(companyId: string | null): Promise<HrDefaults> {
  try {
    return clean(JSON.parse(await readFile(file(companyId), "utf8")));
  } catch {
    return builtInDefaults();
  }
}

export async function saveDefaults(companyId: string | null, raw: Partial<HrDefaults>): Promise<HrDefaults> {
  const d = clean(raw);
  await mkdir(dir, { recursive: true });
  await writeFile(file(companyId), JSON.stringify(d, null, 2), "utf8");
  return d;
}
