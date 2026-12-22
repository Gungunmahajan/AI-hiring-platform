// Survey form round: the questions (objective + written) and how they are marked. Self-contained, so it can be removed without touching the video interview.
import type { HrConfig, QItem } from "./hrConfig";
import type { Question } from "./interviewTypes";

type Job = { title: string };

/** "technical", "hr" or "x1", "x2" ... → how HR set that round up (mode, blocks). */
export function roundSetup(config: HrConfig | undefined, round: string | undefined) {
  const xm = /^x(\d+)$/.exec(String(round ?? ""));
  if (xm) {
    const x = config?.extraRounds?.[Number(xm[1]) - 1];
    return { mode: x?.mode ?? "video", items: (x?.blocks ?? []).flatMap((b) => b.questions), minutes: x?.minutes ?? 0 };
  }
  const key = round === "hr" ? "hr" : "technical";
  return { mode: config?.rounds?.[key]?.mode ?? "video", items: (config?.blocks ?? []).filter((b) => b.round === key).flatMap((b) => b.questions), minutes: config?.rounds?.[key]?.minutes ?? 0 };
}

/** A few sample questions for a job when HR has not written any yet (the demo uses these). */
export function sample(job: Job): QItem[] {
  const t = job.title;
  const mk = (text: string, extra: Partial<QItem>): QItem => ({ id: Math.random().toString(36).slice(2, 10), text, answer: "", weight: 10, minScore: null, milestone: false, onFail: "reject", ...extra });
  return [
    mk(`A stakeholder gives you an unclear task in your ${t} role. What do you do first?`, { type: "mcq", options: ["Start work and fix mistakes later", "Ask questions until the goal and deadline are clear", "Wait until someone explains it again", "Hand it to a colleague"], correct: 1 }),
    mk("You are behind on a deadline. What is the best way to handle it?", { type: "mcq", options: ["Say nothing and work late", "Tell the team early and agree on what can move", "Skip testing to finish on time", "Blame the schedule"], correct: 1 }),
    mk("Which of these shows ownership at work?", { type: "mcq", options: ["Waiting to be told what to fix", "Following up on a problem until it is solved", "Passing the issue to another team", "Only doing the written job description"], correct: 1 }),
    mk("A teammate disagrees with your approach. What is the best first step?", { type: "mcq", options: ["Insist on your way", "Listen, then compare both options on facts", "Escalate to the manager at once", "Agree to avoid conflict"], correct: 1 }),
    mk("You find a mistake in work you already delivered. What do you do?", { type: "mcq", options: ["Hope nobody notices", "Tell the owner, fix it, and say how you will prevent it", "Fix it quietly and say nothing", "Wait for someone to report it"], correct: 1 }),
    mk("Which habit helps most when priorities keep changing?", { type: "mcq", options: ["Work on whatever is newest", "Confirm the top priority with the manager and re-plan", "Keep every task open", "Finish the easiest tasks first"], correct: 1 }),
    mk("How do you best learn a new tool needed for your work?", { type: "mcq", options: ["Wait for training", "Try it on a small real task and ask for feedback", "Ask a colleague to do it", "Skip it"], correct: 1 }),
    mk("A customer or stakeholder is unhappy. What comes first?", { type: "mcq", options: ["Defend the team", "Understand the problem and say what you will do next", "Offer a refund or favour at once", "Forward the message"], correct: 1 }),
    mk(`Describe a project you are proud of that is relevant to a ${t} role. What was your part and what was the result?`, { type: "text", answer: "A real example with the situation, their own actions, and a clear result with numbers if possible.", weight: 20, seconds: 240 }),
    mk("Tell us about a time something went wrong in your work. What did you learn?", { type: "text", answer: "An honest example, what they did to fix it, and what they now do differently.", weight: 20, seconds: 240 }),
    mk(`How would you plan your first 30 days in this ${t} role?`, { type: "text", answer: "A clear plan: learn the team and tools, pick early wins, agree goals with the manager, and check progress.", weight: 20, seconds: 240 }),
    mk("Why do you want this role, and what can you bring to the team?", { type: "text", answer: "A specific reason linked to the role, plus real skills and examples that match what the team needs.", weight: 20, seconds: 240 }),
  ];
}

export function surveyQuestions(job: Job, config: HrConfig | undefined, round: string | undefined): Question[] {
  const setup = roundSetup(config, round);
  const items = (setup.items.filter((q) => q.text.trim()).length ? setup.items.filter((q) => q.text.trim()) : sample(job)).slice(0, 40);
  return items.map((q): Question => {
    const mcq = q.type === "mcq" && (q.options?.length ?? 0) >= 2;
    return {
      id: q.id,
      text: q.text,
      skill: "",
      kind: "technical",
      timeLimitSec: q.seconds ?? (mcq ? 60 : 180),
      expected: q.answer,
      weight: q.weight,
      ...(q.minScore !== null && q.minScore !== undefined ? { minScore: q.minScore } : {}),
      milestone: q.milestone,
      onFail: q.onFail,
      qtype: mcq ? "mcq" : "text",
      ...(mcq ? { options: q.options, correct: q.correct ?? 0 } : {}),
    };
  });
}

/** What the candidate may see: never the right answer. */
export const surveyView = (q: Question) => ({ id: q.id, text: q.text, qtype: q.qtype ?? "text", options: q.options ?? [], timeLimitSec: q.timeLimitSec });

export function mcqEval(q: Question, pick: number) {
  const right = pick === (q.correct ?? -1);
  return { score: right ? 10 : 0, relevance: right ? 10 : 0, depth: right ? 10 : 0, communication: right ? 10 : 0, feedback: right ? "Correct choice." : `Not the right choice. The right answer was: ${q.options?.[q.correct ?? 0] ?? "n/a"}.`, flags: [] as string[] };
}
