// Resume vs JD + HR input → score out of 10. Rule-based and explainable: every point comes from something found (or
// missing) in the resume, and the result lists it (shown on the success page and the HR dashboard).
//
//   skills      must-have (70%) + good-to-have (30%), counting HR's synonyms
//   experience  years found in the resume vs the job's minimum
//   projects    share of the JD's vocabulary present in the resume (60% coverage = full marks)
//   education   highest degree found (+ certifications)
// Weights, cutoff and the HR-review band come from HR input (jobs.config.screening).
import type { HrConfig } from "./hrConfig";

export type Band = "shortlisted" | "review" | "rejected";

export type MatchResult = {
  score100: number;
  score10: number;
  band: Band;
  shortlisted: boolean;
  cutoff10: number;
  reviewFrom10: number;
  parts: { skills: number; experience: number; projects: number; education: number };
  skills: { mustMatched: string[]; mustMissing: string[]; goodMatched: string[]; goodMissing: string[] };
  experience: { years: number | null; min: number; max: number };
  education: { level: string | null; required: string };
  keywords: { matched: string[]; total: number };
  reasons: string[];
};

const STOP = new Set(
  `a an and are as at be been but by can for from has have in into is it its of on or our that the their them this to was we
were will with you your who what when where which while work working build building team teams also able across using use well
within more most other about such they make good strong including help role experience years year should must like etc`.split(/\s+/),
);

const DEGREES: [string, RegExp][] = [
  ["phd", /ph\.?\s?d|doctorate/],
  ["master", /m\.?\s?tech|\bm\.?\s?e\b|\bmca\b|m\.?\s?sc|\bmba\b|master'?s?|m\.?\s?com|pgdm|post\s?graduate/],
  ["bachelor", /b\.?\s?tech|\bb\.?\s?e\b|\bbca\b|b\.?\s?sc|\bbba\b|b\.?\s?com|\bb\.?\s?a\b|bachelor'?s?|graduat(e|ion)|undergraduate/],
  ["diploma", /diploma|polytechnic/],
];
const LEVEL_RANK: Record<string, number> = { any: 0, diploma: 1, bachelor: 2, master: 3, phd: 4 };
const CERTS = /certified|certification|certificate|coursera|udemy|nptel|aws certified|scrum/;

const norm = (s: string) => (s || "").toLowerCase().replace(/\s+/g, " ");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whole-word match that works for C++, Node.js, HTML/CSS. */
export function hasTerm(text: string, term: string): boolean {
  const t = norm(term).trim();
  if (!t) return false;
  const pat = new RegExp(`(?<![a-z0-9])${esc(t).replace(/\\? /g, "[\\s\\-]?")}(?![a-z0-9])`);
  if (pat.test(text)) return true;
  if (t.includes("/")) return t.split("/").filter((p) => p.trim()).every((p) => hasTerm(text, p));
  return false;
}

// common spellings counted even without HR synonyms
const BUILT_IN: string[][] = [
  ["javascript", "js", "es6"], ["typescript", "ts"], ["node.js", "nodejs", "node"], ["react", "react.js", "reactjs"],
  ["next.js", "nextjs"], ["postgresql", "postgres"], ["machine learning", "ml"], ["artificial intelligence", "ai"],
  ["kubernetes", "k8s"], ["amazon web services", "aws"], ["google cloud", "gcp"], ["c#", "csharp"], ["golang", "go"],
  ["rest", "rest api", "restful"], ["ci/cd", "cicd"], ["large language models", "llm", "llms"], ["natural language processing", "nlp"],
];

function variants(skill: string, synonyms: string[][]): string[] {
  const s = norm(skill).trim();
  for (const g of [...synonyms, ...BUILT_IN]) if (g.some((x) => norm(x).trim() === s)) return [...new Set([skill, ...g])];
  return [skill];
}
const skillFound = (text: string, skill: string, syn: string[][]) => variants(skill, syn).some((v) => hasTerm(text, v));

function yearsInResume(text: string): number | null {
  const nums = [...text.matchAll(/(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years|yrs|year)/g)].map((m) => Number(m[1])).filter((n) => n <= 40);
  return nums.length ? Math.max(...nums) : null;
}

function degreeLevel(text: string): string | null {
  for (const [level, re] of DEGREES) if (re.test(text)) return level;
  return null;
}

function jdKeywords(jd: string): string[] {
  const out: string[] = [];
  for (const raw of norm(jd).match(/[a-z][a-z0-9+#.\-]{2,}/g) ?? []) {
    const w = raw.replace(/^[.\-]+|[.\-]+$/g, "");
    if (w.length >= 4 && !STOP.has(w) && !out.includes(w)) out.push(w);
  }
  return out;
}

export type MatchJob = {
  summary: string;
  responsibilities: string[];
  requiredSkills: string[];
  preferredSkills: string[];
  experienceMin: number;
  experienceMax: number;
};

export function matchResume(resumeText: string, job: MatchJob, cfg: HrConfig): MatchResult {
  const text = norm(resumeText);
  const syn = cfg.synonyms;
  const must = job.requiredSkills;
  const good = job.preferredSkills;
  const mustHit = must.filter((s) => skillFound(text, s, syn));
  const goodHit = good.filter((s) => skillFound(text, s, syn));
  const mustRatio = must.length ? mustHit.length / must.length : 1;
  const skills = 100 * (good.length ? 0.7 * mustRatio + (0.3 * goodHit.length) / good.length : mustRatio);

  const years = yearsInResume(text);
  const lo = job.experienceMin;
  const hi = job.experienceMax;
  const experience = !lo ? 100 : years === null ? 0 : years >= lo ? (years > hi + 3 ? 85 : 100) : (100 * years) / lo;

  const kws = jdKeywords(`${job.summary}\n${job.responsibilities.join("\n")}`);
  const kwHit = kws.filter((k) => hasTerm(text, k));
  const projects = kws.length ? Math.min(100, (100 * (kwHit.length / kws.length)) / 0.6) : 100;

  const level = degreeLevel(text);
  let education = level === "phd" || level === "master" ? 100 : level === "bachelor" ? 90 : level === "diploma" ? 60 : 30;
  if (CERTS.test(text)) education = Math.min(100, education + 10);

  const parts = { skills, experience, projects, education };
  const w = cfg.screening.weights;
  const totalW = w.skills + w.experience + w.projects + w.education || 100;
  const score100 = Math.round(((parts.skills * w.skills + parts.experience * w.experience + parts.projects * w.projects + parts.education * w.education) / totalW) * 10) / 10;
  const score10 = Math.round(score100) / 10;

  const reasons: string[] = [];
  const mustMissing = must.filter((s) => !mustHit.includes(s));
  if (mustHit.length) reasons.push(`Has ${mustHit.length} of ${must.length} must-have skills: ${mustHit.join(", ")}`);
  if (mustMissing.length) reasons.push(`Missing must-have skill${mustMissing.length > 1 ? "s" : ""}: ${mustMissing.join(", ")}`);
  if (lo) reasons.push(years === null ? `Experience not found in resume (needs ${lo}+ years)` : `${years} years of experience (needs ${lo}–${hi})`);
  const eduShort = cfg.education !== "any" && LEVEL_RANK[level ?? "any"] < LEVEL_RANK[cfg.education];
  if (eduShort) reasons.push(`Education below the minimum (${cfg.education})`);

  const { cutoff10, reviewFrom10 } = cfg.screening;
  let band: Band = score10 >= cutoff10 ? "shortlisted" : score10 >= reviewFrom10 ? "review" : "rejected";
  if (band === "shortlisted" && eduShort) band = "review"; // a person checks the education gap
  return {
    score100,
    score10,
    band,
    shortlisted: band === "shortlisted",
    cutoff10,
    reviewFrom10,
    parts: { skills: Math.round(parts.skills), experience: Math.round(parts.experience), projects: Math.round(parts.projects), education: Math.round(parts.education) },
    skills: { mustMatched: mustHit, mustMissing, goodMatched: goodHit, goodMissing: good.filter((s) => !goodHit.includes(s)) },
    experience: { years, min: lo, max: hi },
    education: { level, required: cfg.education },
    keywords: { matched: kwHit.slice(0, 25), total: kws.length },
    reasons,
  };
}
