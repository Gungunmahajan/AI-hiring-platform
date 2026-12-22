import { DEFAULT_POLICY, type ProctorPolicy } from "./interviewTypes";
// HR input for one position: what HR fills on /hr/positions. Saved in the interview service as jobs.config (JSON);
// the JD text, responsibilities and skills also go into the job's versioned JD (job_descriptions).
// Used by: resume screening (cutoff, weights, synonyms), the success page (cutoff), scheduling (round minutes) and
// the AI interviewer (questions per round).

export type Difficulty = "easy" | "medium" | "hard";

export type RoundConfig = {
  questions: number; // how many main questions the AI asks
  minutes: number; // interview length (booking duration + timer in the room)
  focus: string[]; // topics the AI should cover
  mustAsk: string[]; // questions asked word for word
  difficulty: Difficulty;
  passMark: number; // out of 10
  enabled?: boolean; // Round 2 can be switched off (default on)
  mode: "video" | "phone" | "form"; // how this round is held: video interview, telephonic, or a written survey form
  bookWithinDays: number; // the applicant must book this round within this many days (0 = no limit)
  resultDelayDays: number; // the final result mail (selected / not selected) goes this many days after HR decides (0 = at once; fractions = hours)
  nextDelayDays: number; // Round 1: send the next-round invite this many days after it ends (0 = right away)
};

/** One interview question in a block. `answer` is the possible (reference) answer the AI scores against; `minScore` null = the default minimum. */
export type QItem = {
  id: string;
  text: string;
  answer: string;
  weight: number; // 1–100, e.g. 10
  minScore: number | null; // 0–10 the answer must reach
  seconds?: number; // time for this question (default 120). The round's interview time is the sum of its questions.
  milestone: boolean; // a milestone question can reject (or hold) the applicant on its own
  onFail: "reject" | "review"; // milestone below the minimum: reject outright, or leave it for HR to decide
  type?: "mcq" | "text"; // survey form: an objective question (options + one right answer) or a written one (default)
  options?: string[]; // mcq: 2 to 6 choices
  correct?: number; // mcq: index of the right choice
};
export type ExtraRound = { id: string; name: string; minutes: number; questions: number; passMark: number; mode: "video" | "phone" | "form"; inviteDays: number; focus: string[]; mustAsk: string[]; blocks?: QBlock[] }; // blocks: its questions, in the same format as Round 1 and Round 2
export type BaseGroup = "skill" | "tech" | "role" | "hr" | "culture" | "problem";
export type BlockGroup = BaseGroup | `x-${string}`; // x-… is a type HR made up (its own group, like Skill-based or Technical)
export type QBlock = { id: string; name: string; round: Round; col?: BlockGroup; questions: QItem[] }; // col: which group of its round the block sits in

export type HrConfig = {
  workMode: "On-site" | "Hybrid" | "Remote";
  openings: number;
  experienceUnit: "years" | "months"; // the experience below is in years or in months (freshers: 6–12 months)
  experienceFrom: number; // the minimum, in that unit
  experienceTo: number; // the maximum, in that unit
  salary: string;
  salaryPeriod: "yearly" | "monthly"; // is the salary HR typed per year (CTC / LPA) or per month
  company: string; // the hiring company, as HR typed it in the JD Builder (the AI uses it to write the JD)
  website: string;
  hrPhone: string; // the company HR contact number candidates see on the job
  aboutCompany: string; // "About the company", shown to candidates
  location: string; // e.g. "Gurugram"
  requirements: string[]; // the "Requirements" list of the JD
  benefits: string[]; // the "Benefits" list of the JD
  roundNames: { technical: string; hr: string }; // HR can rename Round 1 and Round 2
  extraRounds: ExtraRound[]; // rounds HR adds after Round 1 and Round 2 ("3. Add round")
  synonyms: string[][]; // e.g. [["JavaScript","JS"],["Postgres","PostgreSQL"]]
  education: "any" | "diploma" | "bachelor" | "master";
  screening: {
    cutoff10: number; // score >= this shows "Schedule interview"
    reviewFrom10: number; // between this and cutoff: HR review; below: not shortlisted
    weights: { skills: number; experience: number; projects: number; education: number };
  };
  proctoring: ProctorPolicy;
  blocks: QBlock[]; // interview questions grouped in blocks; when present they are the interview (in this order)
  defaultMinScore: number; // minimum answer score (0–10) for questions without their own
  defaultSeconds: number; // time per question (seconds) given to every new question
  defaultWeight: number; // weight given to every new question
  interviewLanguage: string; // the language the interview is held in (one of INTERVIEW_LANGUAGES)
  timezone: string; // the time zone interview slots are shown in (an IANA name, one of TIMEZONES)
  slotMinutes: number; // interview slot length in minutes; 0 = worked out from the questions
  defaultLevel: Difficulty; // difficulty level of the questions: one setting for the whole job (Settings page), used by both rounds
  questionBriefHr: string; // the same for Round 2 (Discovery Call)
  questionBrief: string; // HR's short description of the questions wanted for this job (the AI writes them from it)
  nextInterview: { requireMilestones: boolean; requireQuestionMins: boolean }; // extra conditions for sending Round 2 automatically
  rounds: {
    technical: RoundConfig & { nextRound: "auto" | "hr_approves" };
    hr: RoundConfig;
  };
};

// The HR screening round, in this order. Each question covers one block of HR's checklist, so the candidate answers a
// block at a time (about 8 questions in 25 minutes) instead of 35 one-line questions.
export const DEFAULT_HR_QUESTIONS = [
  "Please introduce yourself briefly: your total and relevant work experience, what you do in your current role, your key skills, and your highest qualification.",
  "Are you currently working or looking for a job? Tell me your current organisation, designation and location, and whether you work from the office, remotely or in a hybrid model.",
  "What is the reason for your job change, and why are you interested in this particular opportunity?",
  "What is your current CTC and monthly in-hand salary, what is your expected CTC, is it negotiable, and do you have any other offers in hand?",
  "What is your official notice period? Have you already resigned, how soon could you join if selected, and is an early release or notice buyout possible?",
  "Are you comfortable with our job location, the required work shifts, working from the office if the role needs it, and relocating if required?",
  "How comfortable are you attending virtual or face-to-face interviews, and are you available for the next round? Is there anything else you would like us to know about your profile?",
];

// For freshers and interns (HR's "FRESHER" list): education, internships, projects, strengths and joining.
export const FRESHER_HR_QUESTIONS = [
  "Please introduce yourself briefly: your highest educational qualification, your college or university, and your year of passing.",
  "What is your current location, and are you comfortable working from the office or relocating if required?",
  "Do you have any internship or training experience? Please tell me about it.",
  "What are your key skills, and have you worked on any academic or personal projects?",
  "Why are you interested in this job opportunity, and why should we hire you?",
  "What are your strengths?",
  "How soon can you join, and what are your salary expectations?",
];

export const INTERVIEW_LANGUAGES = ["English", "Hindi"] as const;
export const TIMEZONES: [string, string][] = [["Asia/Kolkata", "India (IST, UTC+5:30)"], ["Asia/Dubai", "Dubai (GST, UTC+4)"], ["Asia/Singapore", "Singapore (SGT, UTC+8)"], ["Europe/London", "London (GMT/BST)"], ["Europe/Berlin", "Central Europe (CET)"], ["America/New_York", "US Eastern (ET)"], ["America/Los_Angeles", "US Pacific (PT)"], ["Australia/Sydney", "Sydney (AEST)"]];
export const SLOT_MINUTES = [0, 15, 20, 30, 45, 60, 90] as const;

export const DEFAULT_CONFIG: HrConfig = {
  workMode: "On-site",
  openings: 1,
  experienceUnit: "years",
  experienceFrom: 0,
  experienceTo: 3,
  salary: "",
  salaryPeriod: "yearly",
  company: "",
  website: "",
  hrPhone: "",
  aboutCompany: "",
  location: "",
  requirements: [],
  benefits: [],
  roundNames: { technical: "Skill Showcase", hr: "Discovery Call" },
  extraRounds: [],
  synonyms: [],
  education: "any",
  proctoring: DEFAULT_POLICY,
  blocks: [],
  defaultMinScore: 5,
  defaultSeconds: 120,
  defaultWeight: 10,
  interviewLanguage: "English",
  timezone: "Asia/Kolkata",
  slotMinutes: 0,
  defaultLevel: "medium",
  questionBrief: "",
  questionBriefHr: "",
  nextInterview: { requireMilestones: true, requireQuestionMins: false },
  screening: { cutoff10: 6, reviewFrom10: 5, weights: { skills: 50, experience: 25, projects: 15, education: 10 } },
  rounds: {
    technical: { questions: 9, minutes: 35, focus: [], mustAsk: [], difficulty: "medium", passMark: 7, nextRound: "auto", mode: "video", bookWithinDays: 3, nextDelayDays: 1, resultDelayDays: 2 },
    hr: { questions: 6, minutes: 25, focus: ["communication", "notice period", "salary expectations"], mustAsk: DEFAULT_HR_QUESTIONS, difficulty: "easy", passMark: 6, mode: "video", bookWithinDays: 3, nextDelayDays: 0, resultDelayDays: 2 },
  },
};

const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const strs = (v: unknown, max = 30) =>
  (Array.isArray(v) ? v : [])
    .map((s) => String(s ?? "").trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, max);
const pick = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);

function round(v: unknown, d: RoundConfig): RoundConfig {
  const r = (v ?? {}) as Partial<RoundConfig> & Record<string, unknown>;
  return {
    questions: Math.round(num(r.questions, 1, 40, d.questions)),
    minutes: Math.round(num(r.minutes, 1, 240, d.minutes)),
    focus: strs(r.focus),
    mustAsk: strs(r.mustAsk ?? r.must_ask, 10),
    difficulty: pick(r.difficulty, ["easy", "medium", "hard"] as const, d.difficulty),
    passMark: num(r.passMark ?? r.pass_mark, 0, 10, d.passMark),
    enabled: r.enabled !== false,
    mode: pick(r.mode, ["video", "phone", "form"] as const, d.mode),
    bookWithinDays: Math.round(num(r.bookWithinDays, 0, 30, d.bookWithinDays) * 24) / 24,
    nextDelayDays: Math.round(num(r.nextDelayDays, 0, 14, d.nextDelayDays) * 24) / 24,
    resultDelayDays: Math.round(num(r.resultDelayDays, 0, 14, d.resultDelayDays) * 24) / 24,
  };
}

const uid = () => Math.random().toString(36).slice(2, 10);

function blocks(v: unknown): QBlock[] {
  return (Array.isArray(v) ? v : []).slice(0, 12).map((b: Record<string, unknown>) => ({
    id: String(b?.id || uid()).slice(0, 24),
    name: String(b?.name ?? "").trim().slice(0, 60) || "Questions",
    round: (b?.round === "hr" ? "hr" : "technical") as Round,
    ...(["skill", "tech", "role", "hr", "culture", "problem"].includes(b?.col as string) || /^x-[a-z0-9-]{1,40}$/.test(String(b?.col)) ? { col: b.col as BlockGroup } : {}),
    questions: (Array.isArray(b?.questions) ? (b.questions as Record<string, unknown>[]) : []).slice(0, 30)
      .map((q) => ({
        id: String(q?.id || uid()).slice(0, 24),
        text: String(q?.text ?? "").trim().slice(0, 600),
        answer: String(q?.answer ?? "").trim().slice(0, 1500),
        weight: Math.round(num(q?.weight, 1, 100, 10)),
        minScore: q?.minScore === null || q?.minScore === undefined || q?.minScore === "" ? null : num(q.minScore, 0, 10, 5),
        seconds: Math.round(num(q?.seconds, 20, 900, 120)),
        milestone: q?.milestone === true,
        onFail: (q?.onFail === "review" ? "review" : "reject") as "reject" | "review",
        ...(q?.type === "mcq" ? (() => {
          const options = (Array.isArray(q?.options) ? (q.options as unknown[]) : []).map((o) => String(o ?? "").trim().slice(0, 200)).filter(Boolean).slice(0, 6);
          return options.length >= 2 ? { type: "mcq" as const, options, correct: Math.max(0, Math.min(options.length - 1, Math.round(Number(q?.correct) || 0))) } : {};
        })() : {}),
      }))
      .filter((q) => q.text.length >= 3),
  }));
}

/** Accepts anything (stored JSON, form input) and returns a complete, valid config. */
export function normalizeConfig(raw: unknown): HrConfig {
  const c = (raw ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const d = DEFAULT_CONFIG;
  const s = c.screening ?? {};
  const w = s.weights ?? {};
  const cutoff = num(s.cutoff10, 0, 10, d.screening.cutoff10);
  const t = c.rounds?.technical ?? {};
  return {
    workMode: pick(c.workMode, ["On-site", "Hybrid", "Remote"] as const, d.workMode),
    openings: Math.round(num(c.openings, 1, 500, 1)),
    experienceUnit: pick(c.experienceUnit, ["years", "months"] as const, "years"),
    experienceFrom: Math.round(num(c.experienceFrom, 0, 600, 0)),
    experienceTo: Math.round(Math.max(num(c.experienceFrom, 0, 600, 0), num(c.experienceTo, 0, 600, 3))),
    salary: String(c.salary ?? "").slice(0, 80),
    salaryPeriod: pick(c.salaryPeriod, ["yearly", "monthly"] as const, "yearly"),
    company: String(c.company ?? "").trim().slice(0, 120),
    website: String(c.website ?? "").trim().slice(0, 200),
    hrPhone: String(c.hrPhone ?? "").replace(/[^\d+()\-\s]/g, "").trim().slice(0, 25),
    aboutCompany: String(c.aboutCompany ?? "").trim().slice(0, 1500),
    location: String(c.location ?? "").slice(0, 120),
    requirements: strs(c.requirements, 30),
    benefits: strs(c.benefits, 20),
    roundNames: {
      technical: String(c.roundNames?.technical ?? "").trim().slice(0, 60) || d.roundNames.technical,
      hr: String(c.roundNames?.hr ?? "").trim().slice(0, 60) || d.roundNames.hr,
    },
    extraRounds: (Array.isArray(c.extraRounds) ? c.extraRounds : []).slice(0, 5).map((x: Record<string, unknown>, i: number): ExtraRound => ({
      id: String(x?.id ?? `r${i + 3}`).replace(/[^a-z0-9_-]/gi, "").slice(0, 24) || `r${i + 3}`,
      name: String(x?.name ?? "").trim().slice(0, 60), // HR types it; empty is allowed while they are still setting the round up
      minutes: Math.round(num(x?.minutes, 5, 120, 20)),
      questions: Math.round(num(x?.questions, 1, 15, 6)),
      passMark: num(x?.passMark, 0, 10, 6),
      mode: pick(x?.mode, ["video", "phone", "form"] as const, "video"), // how this round is held
      inviteDays: Math.round(num(x?.inviteDays, 0, 14, 1)), // days after the previous round before this round's invite goes out (0 = right away)
      focus: strs(x?.focus, 12),
      mustAsk: strs(x?.mustAsk, 20),
      blocks: blocks(x?.blocks),
    })),
    synonyms: (Array.isArray(c.synonyms) ? c.synonyms : []).map((g: unknown) => strs(g, 8)).filter((g: string[]) => g.length > 1).slice(0, 40),
    education: pick(c.education, ["any", "diploma", "bachelor", "master"] as const, d.education),
    screening: {
      cutoff10: cutoff,
      reviewFrom10: Math.min(cutoff, num(s.reviewFrom10, 0, 10, d.screening.reviewFrom10)),
      weights: {
        skills: num(w.skills, 0, 100, d.screening.weights.skills),
        experience: num(w.experience, 0, 100, d.screening.weights.experience),
        projects: num(w.projects, 0, 100, d.screening.weights.projects),
        education: num(w.education, 0, 100, d.screening.weights.education),
      },
    },
    blocks: blocks(c.blocks),
    defaultMinScore: num(c.defaultMinScore, 0, 10, d.defaultMinScore),
    defaultSeconds: Math.round(num(c.defaultSeconds, 20, 900, d.defaultSeconds)),
    defaultWeight: Math.round(num(c.defaultWeight, 1, 100, d.defaultWeight)),
    interviewLanguage: pick(c.interviewLanguage, INTERVIEW_LANGUAGES, d.interviewLanguage),
    timezone: pick(c.timezone, TIMEZONES.map(([id]) => id), d.timezone),
    slotMinutes: pick(String(c.slotMinutes ?? 0), SLOT_MINUTES.map(String), "0") === "0" ? 0 : Number(c.slotMinutes),
    defaultLevel: pick(c.defaultLevel, ["easy", "medium", "hard"] as const, d.defaultLevel),
    questionBrief: String(c.questionBrief ?? "").trim().slice(0, 800),
    questionBriefHr: String(c.questionBriefHr ?? "").trim().slice(0, 800),
    nextInterview: {
      requireMilestones: c.nextInterview?.requireMilestones === undefined ? d.nextInterview.requireMilestones : Boolean(c.nextInterview.requireMilestones),
      requireQuestionMins: c.nextInterview?.requireQuestionMins === undefined ? d.nextInterview.requireQuestionMins : Boolean(c.nextInterview.requireQuestionMins),
    },
    proctoring: {
      maxWarnings: Math.round(num(c.proctoring?.maxWarnings, 1, 10, d.proctoring.maxWarnings)),
      maxTabSwitches: Math.round(num(c.proctoring?.maxTabSwitches, 1, 20, d.proctoring.maxTabSwitches)),
      maxInactiveSec: Math.round(num(c.proctoring?.maxInactiveSec, 10, 900, d.proctoring.maxInactiveSec)),
      maxCameraInterruptionSec: Math.round(num(c.proctoring?.maxCameraInterruptionSec, 10, 900, d.proctoring.maxCameraInterruptionSec)),
      multiFaceLimit: Math.round(num(c.proctoring?.multiFaceLimit, 1, 20, d.proctoring.multiFaceLimit)),
      autoTerminate: c.proctoring?.autoTerminate === undefined ? d.proctoring.autoTerminate : Boolean(c.proctoring.autoTerminate),
      requireScreenShare: c.proctoring?.requireScreenShare === undefined ? DEFAULT_POLICY.requireScreenShare : Boolean(c.proctoring.requireScreenShare),
    },
    rounds: {
      technical: { ...round(t, d.rounds.technical), nextRound: t.nextRound === "hr_approves" ? "hr_approves" : "auto" },
      hr: round(c.rounds?.hr, d.rounds.hr),
    },
  };
}

/** The shape the Python service reads (snake_case keys it uses for minutes / pass mark / invite mode). */
export function toServiceConfig(c: HrConfig) {
  return {
    ...c,
    rounds: {
      technical: { ...c.rounds.technical, pass_mark: c.rounds.technical.passMark, next_round: c.rounds.technical.nextRound },
      hr: { ...c.rounds.hr, pass_mark: c.rounds.hr.passMark },
    },
  };
}

export type Round = "technical" | "hr";
/** Any AI interview round key: "technical" (Round 1), "hr" (Round 2), "x1" (Round 3), "x2" (Round 4) ... */
export type AnyRound = Round | `x${number}`;
export const ROUND_LABEL: Record<Round, string> = { technical: "Round 1 · Skill Showcase", hr: "Round 2 · Discovery Call" };
/** "Round 3 · Panel Chat": an extra round uses the name HR typed (config.extraRounds[n-1].name). */
export function roundLabel(round: string | undefined | null, config?: { extraRounds?: { name?: string }[] } | null): string {
  if (round === "hr" || round === "technical") return ROUND_LABEL[round];
  const m = /^x(\d+)$/.exec(round ?? "");
  if (!m) return ROUND_LABEL.technical;
  const nm = config?.extraRounds?.[Number(m[1]) - 1]?.name?.trim();
  return `Round ${Number(m[1]) + 2}${nm ? ` · ${nm}` : ""}`;
}

/** The salary as candidates read it: what HR typed, with "per month" or "per year" added when the text does not already say it. */
export function salaryText(c: Pick<HrConfig, "salary" | "salaryPeriod">): string {
  const t = c.salary.trim();
  if (!t) return "";
  if (/lpa|lakh|lac|per\s*(month|year|annum)|\/\s*(mo|month|yr|year)|monthly|yearly|annual|p\.?\s?a\b|ctc/i.test(t)) return t;
  return `${t} ${c.salaryPeriod === "monthly" ? "per month" : "per year"}`;
}

/** The experience as candidates read it: "0–3 yrs", or "6–12 months" when HR set it in months. */
export function experienceText(min: number, max: number, c: Pick<HrConfig, "experienceUnit" | "experienceFrom" | "experienceTo">): string {
  if (c.experienceUnit === "months") return c.experienceFrom === c.experienceTo ? `${c.experienceFrom} months` : `${c.experienceFrom}–${c.experienceTo} months`;
  return min === max ? `${min} yrs` : `${min}–${max} yrs`;
}
