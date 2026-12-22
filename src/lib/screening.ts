// Explainable resume screening (v0 — rule based).
// Every score comes with evidence: which skills matched, where in the resume,
// what is missing and why. Later this is replaced/augmented by an LLM call
// (OpenAI / Claude / Gemini via the FastAPI backend) using the same output shape.

import type { Job } from "./jobs";

// Synonyms / aliases so "postgres", "PostgreSQL" and "SQL" are understood.
const SKILL_ALIASES: Record<string, string[]> = {
  python: ["python", "py"],
  "machine learning": ["machine learning", "ml", "scikit-learn", "sklearn", "xgboost", "deep learning", "pytorch", "tensorflow"],
  llm: ["llm", "large language model", "gpt", "openai", "claude", "gemini", "langchain", "rag", "prompt engineering", "llama"],
  nlp: ["nlp", "natural language processing", "spacy", "nltk", "transformers", "hugging face", "huggingface", "bert"],
  sql: ["sql", "mysql", "postgresql", "postgres", "sqlite", "t-sql", "pl/sql", "oracle"],
  langchain: ["langchain", "langgraph", "llamaindex"],
  excel: ["excel", "spreadsheet", "vlookup", "pivot table", "google sheets"],
  statistics: ["statistics", "statistical", "hypothesis testing", "regression", "a/b test", "probability"],
  "power bi": ["power bi", "powerbi", "dax"],
  tableau: ["tableau"],
  react: ["react", "react.js", "reactjs"],
  typescript: ["typescript", "ts"],
  "node.js": ["node.js", "nodejs", "node", "express", "nestjs"],
  "next.js": ["next.js", "nextjs"],
  postgresql: ["postgresql", "postgres"],
  "tailwind css": ["tailwind", "tailwind css", "tailwindcss"],
  fastapi: ["fastapi", "fast api"],
  django: ["django"],
  docker: ["docker", "kubernetes", "container"],
  redis: ["redis"],
  figma: ["figma"],
  "ui design": ["ui design", "ui/ux", "ui ux", "user interface", "visual design", "interface design"],
  prototyping: ["prototyping", "prototype", "wireframe", "wireframing"],
  "user research": ["user research", "usability testing", "user interviews", "personas"],
  "design systems": ["design system", "design systems", "component library"],
  illustrator: ["illustrator", "photoshop", "adobe"],
  testing: ["testing", "test cases", "qa", "quality assurance", "manual testing", "regression testing"],
  selenium: ["selenium", "webdriver"],
  "api testing": ["api testing", "postman", "rest assured", "restassured"],
  playwright: ["playwright", "cypress"],
};

/** Known skills that a job description mentions (used when an outside job form sends only free-text JD). */
export function skillsInText(text: string): string[] {
  const t = text.replace(/\s+/g, " ");
  return Object.keys(SKILL_ALIASES).filter((skill) => findSkill(t, skill) !== null);
}

export type SkillEvidence = { skill: string; snippet: string };

export type Decision = "proceed" | "hr_review" | "not_matched";

export type ScreeningResult = {
  jobId: string;
  jobTitle: string;
  score: number; // 0..100
  decision: Decision;
  breakdown: { required: number; preferred: number; experience: number };
  matchedRequired: SkillEvidence[];
  missingRequired: string[];
  matchedPreferred: SkillEvidence[];
  missingPreferred: string[];
  experienceYears: number | null;
  experienceNote: string;
  reasons: string[];
  improvementTips: string[];
  alternatives: { jobId: string; title: string; score: number }[];
};

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findSkill(text: string, skill: string): SkillEvidence | null {
  const aliases = SKILL_ALIASES[skill.toLowerCase()] ?? [skill.toLowerCase()];
  for (const alias of aliases) {
    // word boundaries that also work for tokens like "node.js" or "c++"
    const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(alias)}s?(?=$|[^a-z0-9])`, "i");
    const m = re.exec(text);
    if (m) {
      const at = m.index + m[1].length;
      const start = Math.max(0, at - 55);
      const end = Math.min(text.length, at + alias.length + 55);
      const snippet =
        (start > 0 ? "…" : "") +
        text.slice(start, end).replace(/\s+/g, " ").trim() +
        (end < text.length ? "…" : "");
      return { skill, snippet };
    }
  }
  return null;
}

function extractYears(text: string): number | null {
  const re = /(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+\w+){0,3}\s+(?:experience|exp)/gi;
  let best: number | null = null;
  for (const m of text.matchAll(re)) {
    const n = parseFloat(m[1]);
    if (n <= 40 && (best === null || n > best)) best = n;
  }
  if (best === null && /\bintern(ship)?\b/i.test(text)) return 0.5;
  return best;
}

function scoreAgainst(text: string, job: Job) {
  const matchedRequired: SkillEvidence[] = [];
  const missingRequired: string[] = [];
  for (const s of job.requiredSkills) {
    const ev = findSkill(text, s);
    if (ev) matchedRequired.push(ev);
    else missingRequired.push(s);
  }
  const matchedPreferred: SkillEvidence[] = [];
  const missingPreferred: string[] = [];
  for (const s of job.preferredSkills) {
    const ev = findSkill(text, s);
    if (ev) matchedPreferred.push(ev);
    else missingPreferred.push(s);
  }

  const years = extractYears(text);
  let expScore: number;
  let experienceNote: string;
  if (job.experience.min === 0) {
    expScore = 1;
    experienceNote =
      years === null ? "Fresher-friendly role — no minimum experience required." : `About ${years} year(s) found — fits the ${job.experience.min}–${job.experience.max} year range.`;
  } else if (years === null) {
    expScore = 0.5;
    experienceNote = `Could not find clear years of experience (role needs ${job.experience.min}–${job.experience.max} years). HR can verify this.`;
  } else if (years >= job.experience.min) {
    expScore = 1;
    experienceNote = `About ${years} year(s) of experience found — meets the ${job.experience.min}+ year requirement.`;
  } else {
    expScore = Math.max(0, years / job.experience.min);
    experienceNote = `About ${years} year(s) found — role asks for ${job.experience.min}–${job.experience.max} years.`;
  }

  // A job without a skill list in that group can't penalise the candidate for it.
  const required = job.requiredSkills.length ? matchedRequired.length / job.requiredSkills.length : 1;
  const preferred = job.preferredSkills.length ? matchedPreferred.length / job.preferredSkills.length : 1;
  const score = Math.round(required * 60 + preferred * 20 + expScore * 20);

  return {
    score,
    breakdown: {
      required: Math.round(required * 100),
      preferred: Math.round(preferred * 100),
      experience: Math.round(expScore * 100),
    },
    matchedRequired,
    missingRequired,
    matchedPreferred,
    missingPreferred,
    experienceYears: years,
    experienceNote,
  };
}

// Illustrative thresholds — calibrate with real data before production.
export const THRESHOLDS = { proceed: 80, review: 60 };

export function screenResume(rawText: string, job: Job, allJobs: Job[] = []): ScreeningResult {
  const text = rawText.replace(/\s+/g, " ");
  const s = scoreAgainst(text, job);

  let decision: Decision =
    s.score >= THRESHOLDS.proceed ? "proceed" : s.score >= THRESHOLDS.review ? "hr_review" : "not_matched";
  // A missing mandatory skill never auto-proceeds; it goes to a human.
  if (decision === "proceed" && s.missingRequired.length > 0) decision = "hr_review";

  const reasons: string[] = [];
  if (s.matchedRequired.length)
    reasons.push(`Matched ${s.matchedRequired.length} of ${job.requiredSkills.length} required skills: ${s.matchedRequired.map((m) => m.skill).join(", ")}.`);
  if (s.missingRequired.length)
    reasons.push(`Required skill${s.missingRequired.length > 1 ? "s" : ""} not found in resume: ${s.missingRequired.join(", ")}.`);
  if (s.matchedPreferred.length)
    reasons.push(`Bonus skills found: ${s.matchedPreferred.map((m) => m.skill).join(", ")}.`);
  reasons.push(s.experienceNote);

  const improvementTips = [
    ...s.missingRequired.map((sk) => `Build a small project using ${sk} and mention it clearly on your resume.`),
    ...s.missingPreferred.slice(0, 2).map((sk) => `Learning ${sk} would strengthen your profile for this role.`),
  ];
  if (improvementTips.length === 0)
    improvementTips.push("Add measurable impact to your projects (numbers, users, accuracy) to stand out further.");

  const alternatives = allJobs
    .filter((j) => j.id !== job.id && j.status !== "closed")
    .map((j) => ({ jobId: j.id, title: j.title, score: scoreAgainst(text, j).score }))
    .filter((a) => a.score >= THRESHOLDS.review && a.score > s.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  return {
    jobId: job.id,
    jobTitle: job.title,
    score: s.score,
    decision,
    breakdown: s.breakdown,
    matchedRequired: s.matchedRequired,
    missingRequired: s.missingRequired,
    matchedPreferred: s.matchedPreferred,
    missingPreferred: s.missingPreferred,
    experienceYears: s.experienceYears,
    experienceNote: s.experienceNote,
    reasons,
    improvementTips,
    alternatives,
  };
}

// Demo resumes so the flow can be tried without a file.
export const SAMPLE_RESUMES = {
  strong: `Riya Sharma — AI / ML Engineer, Gurugram
Summary: 1.5 years of experience building machine learning and LLM applications in Python.
Experience: ML Engineer Intern → Associate, DataWorks (2025–present). Built a RAG chatbot with LangChain and OpenAI GPT
over 20k support documents; fine-tuned a BERT model for NLP intent classification (F1 0.91).
Wrote SQL pipelines on PostgreSQL for feature generation. Deployed FastAPI services with Docker.
Skills: Python, PyTorch, scikit-learn, LangChain, Hugging Face Transformers, SQL, Git.
Education: B.Tech Computer Science, 2025.`,
  weak: `Aman Verma — Graphic Designer, Delhi
Summary: Creative graphic designer with 2 years of experience in branding and social media creatives.
Experience: Designer at PixelCraft Studio — posters, logos, Instagram campaigns.
Freelance UI design for a food-delivery app: wireframes and clickable flows in Figma.
Skills: Adobe Photoshop, Illustrator, Canva, Figma, typography, colour theory.
Education: B.Des Communication Design.`,
};
