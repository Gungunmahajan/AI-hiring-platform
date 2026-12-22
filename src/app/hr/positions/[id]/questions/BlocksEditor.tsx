"use client";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState, useTransition } from "react";
import type { BaseGroup, BlockGroup, ExtraRound, QBlock, QItem } from "@/lib/hrConfig";
import { rephraseQuestionFor, saveBlocks, saveQuestionSettings, suggestAnswersFor, suggestBlocksFor, suggestBriefFor, suggestTypesFor } from "../../actions";
import { Info, StepHead } from "../../Info";
import { SurveyWriter } from "./SurveyWriter";

type Round = "technical" | "hr";
type EBlock = QBlock & { x?: string }; // x: the id of the extra round (3, 4, 5…) the block belongs to; Round 1 and 2 blocks have none
const ROUND_TITLE: Record<Round, { title: string; sub: string }> = {
  technical: { title: "Round 1 · Skill Showcase", sub: "Skills and technical questions." },
  hr: { title: "Round 2 · Discovery Call (optional)", sub: "HR screening, culture and problem solving." },
};
const uid = () => Math.random().toString(36).slice(2, 10);
const field = "w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-100";
const small = "text-[11px] font-semibold uppercase tracking-wide text-ink/45";

const newQ = (): QItem => ({ id: uid(), text: "", answer: "", weight: 10, minScore: null, milestone: false, seconds: 120, onFail: "reject" });

const colOf = (b: QBlock): BlockGroup => b.col ?? (b.round === "hr" ? (/cultur/i.test(b.name) ? "culture" : /problem/i.test(b.name) ? "problem" : "hr") : /technical/i.test(b.name) ? "tech" : /role|responsib/i.test(b.name) ? "role" : "skill");
type Plan = Record<BaseGroup, number>;
const DEFAULT_PLAN: Plan = { skill: 4, tech: 4, role: 0, hr: 4, culture: 2, problem: 2 };
const PLAN_ROWS: { round: Round; items: { id: BaseGroup; label: string; tip: string }[] }[] = [
  { round: "technical", items: [
    { id: "skill", label: "Skill-based questions", tip: "Questions on the must-have skills from your JD." },
    { id: "tech", label: "Technical questions", tip: "Practical questions for this role." },
    { id: "role", label: "Role & responsibility questions", tip: "Questions on the day-to-day duties of this job and how the candidate's past work matches them." },
  ] },
  { round: "hr", items: [
    { id: "hr", label: "HR screening", tip: "Current job, notice period, salary." },
    { id: "culture", label: "Cultural questions", tip: "Teamwork and work style." },
    { id: "problem", label: "Problem-solving questions", tip: "Short situations that show how they think." },
  ] },
];

export function BlocksEditor({ id, initial, defaultMin, defaultSeconds, defaultWeight, level: levelInitial, brief: briefInitial, briefHr: briefHrInitial, names, extraInitial, modes }: { modes: Record<Round, "video" | "phone" | "form">; id: string; initial: QBlock[]; defaultMin: number; defaultSeconds: number; defaultWeight: number; level: "easy" | "medium" | "hard"; brief: string; briefHr: string; names: { technical: string; hr: string }; extraInitial: ExtraRound[] }) {
  const router = useRouter();
  // a question with no minimum score yet starts from the default in Settings
  const [blocks, setBlocks] = useState<EBlock[]>([...initial.map((b) => ({ ...b, questions: b.questions.map((q) => (q.minScore === null ? { ...q, minScore: defaultMin } : q)) })), ...extraInitial.flatMap((r) => (r.blocks ?? []).map((b): EBlock => ({ ...b, x: r.id })))]);
  const [rname, setRname] = useState(names); // HR can rename Round 1 and Round 2
  const [extra, setExtra] = useState<ExtraRound[]>(extraInitial); // "3. Add round"
  const [active, setActive] = useState<string>("technical"); // which round is open: "technical", "hr" or an extra round id
  // The question settings live in the Describe card now: every new question starts from these values.
  const [minS, setMinS] = useState(String(defaultMin));
  const [timeS, setTimeS] = useState(String(defaultSeconds / 60));
  const [wS, setWS] = useState(String(defaultWeight));
  const [level, setLevel] = useState<"easy" | "medium" | "hard">(levelInitial);
  const clamp = (t: string, lo: number, hi: number, d: number) => { const n = Number(t); return t.trim() !== "" && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  const defMin = clamp(minS, 0, 10, defaultMin);
  const defSec = Math.round(clamp(timeS, 0.5, 15, 2) * 60);
  const defW = Math.round(clamp(wS, 1, 100, 10));
  const [note, setNote] = useState("");
  const [defMile, setDefMile] = useState(false); // new questions start as milestone questions or not
  const [briefT, setBriefT] = useState(briefInitial); // HR's description of the questions wanted for Round 1; the AI fills it first
  const [briefH, setBriefH] = useState(briefHrInitial); // and its own for Round 2
  const roundKey: "technical" | "hr" = active === "hr" ? "hr" : "technical";
  const brief = roundKey === "hr" ? briefH : briefT;
  const setBrief = roundKey === "hr" ? setBriefH : setBriefT;
  const [briefBusy, setBriefBusy] = useState(false);
  const [plan, setPlan] = useState<Plan>(() => {
    if (!initial.length) return DEFAULT_PLAN;
    const n = (g: BaseGroup) => initial.filter((b) => colOf(b) === g).reduce((t, b) => t + b.questions.length, 0);
    return { skill: n("skill"), tech: n("tech"), role: n("role"), hr: n("hr"), culture: n("culture"), problem: n("problem") };
  });
  // A type HR makes up themselves: the AI writes its questions at once (like the others) and adds them as a block to the open round.
  const [customName, setCustomName] = useState("");
  const [customCount, setCustomCount] = useState(3);
  const [pending, setPending] = useState<{ id: string; name: string; count: number; round: Round }[]>([]); // marked types: the AI writes them when HR presses "Update questions"
  const [customMsg, setCustomMsg] = useState("");
  const [ideas, setIdeas] = useState<string[]>([]);
  const [ideasBusy, setIdeasBusy] = useState(false);
  async function suggestTypes() {
    setIdeasBusy(true); setCustomMsg("");
    const round: Round = active === "hr" ? "hr" : "technical";
    const have = blocks.filter((b) => !b.x && b.round === round).map((b) => b.name);
    const r = await suggestTypesFor(id, round, have);
    setIdeasBusy(false);
    if (!r.ok) return setCustomMsg(r.error);
    setIdeas(r.names);
  }
  const [added, setAdded] = useState<Set<string>>(new Set()); // questions HR added here: only these get "Rephrase with AI"
  const freshQ = useRef<Set<string>>(new Set()); // questions HR just added: once typed, the AI offers to rephrase them (popup)
  const mkQ = (): QItem => { const q = { ...newQ(), weight: defW, seconds: defSec, minScore: defMin, milestone: defMile }; freshQ.current.add(q.id); setAdded((a) => new Set(a).add(q.id)); return q; }; // a new question takes its values from Settings
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState<"ai" | "save" | null>(null);
  const [over, setOver] = useState<string | null>(null); // question id or "end:<blockId>" under the dragged question
  const drag = useRef<{ qid: string } | null>(null);
  const blockDrag = useRef<string | null>(null); // a whole block being dragged (by its grip)
  const [overBlock, setOverBlock] = useState<string | null>(null);
  const [, start] = useTransition();
  // "Rephrase with AI" popup: the question being rewritten, the AI's version, and what HR picks.
  const [rp, setRp] = useState<{ bid: string; qid: string; original: string; text: string; answer: string; busy: boolean; error: string } | null>(null);
  async function rephrase(bid: string, qid: string, original: string) {
    setRp({ bid, qid, original, text: "", answer: "", busy: true, error: "" });
    const blk = blocks.find((x) => x.id === bid);
    const r = await rephraseQuestionFor(id, original, blk?.name ?? "", (blk?.questions ?? []).filter((x) => x.id !== qid).map((x) => x.text).filter((t) => t.trim()));
    const a = r.ok ? await suggestAnswersFor(id, [r.text]) : null; // the answer is written for the new wording too
    setRp((cur) => (cur && cur.qid === qid ? { ...cur, busy: false, text: r.ok ? r.text : "", answer: a && a.ok ? a.answers[0] ?? "" : "", error: r.ok ? "" : r.error } : cur));
  }
  const [writing, setWriting] = useState<Set<string>>(new Set()); // questions whose possible answer the AI is writing now

  /** The AI fills the possible answer for questions that have text but no answer yet (HR does not write it). */
  async function fillAnswers(list: EBlock[]): Promise<EBlock[]> {
    const todo = list.flatMap((b) => b.questions.filter((q) => q.text.trim().length >= 3 && !q.answer.trim()));
    if (!todo.length) return list;
    const ids = new Set(todo.map((q) => q.id));
    setWriting((w) => new Set([...w, ...ids]));
    const r = await suggestAnswersFor(id, todo.map((q) => q.text));
    setWriting((w) => { const n = new Set(w); ids.forEach((x) => n.delete(x)); return n; });
    if (!r.ok) return list;
    const by = new Map(todo.map((q, i) => [q.id, r.answers[i]]));
    const out = list.map((b) => ({ ...b, questions: b.questions.map((q) => (by.has(q.id) && !q.answer.trim() ? { ...q, answer: by.get(q.id) as string } : q)) }));
    setBlocks((cur) => cur.map((b) => ({ ...b, questions: b.questions.map((q) => (by.has(q.id) && !q.answer.trim() ? { ...q, answer: by.get(q.id) as string } : q)) })));
    return out;
  }
  const ran = useRef<Record<string, boolean>>({});

  /** Writes the questions for the round that is open (Round 1 or Round 2) from its own counts; the other round is left as it is. */
  function generate() {
    setMsg("");
    const round: Round = active === "hr" ? "hr" : "technical";
    const mine = PLAN_ROWS.find((r) => r.round === round)?.items.map((i) => i.id) ?? [];
    const marked = pending.filter((c) => c.round === round && c.count > 0);
    if (!mine.some((g) => plan[g] > 0) && !marked.length) return setMsg("Choose at least one question to generate.");
    const only: Plan = { skill: 0, tech: 0, role: 0, hr: 0, culture: 0, problem: 0 };
    mine.forEach((g) => { only[g] = plan[g]; });
    setBusy("ai");
    start(async () => {
      const st = await saveQuestionSettings(id, { minScore: defMin, seconds: defSec, weight: defW, level, applyAll: false }); // the level decides how hard the AI writes
      if (!st.ok) { setBusy(null); return setMsg(st.error); }
      const r = await suggestBlocksFor(id, only, brief, marked.map((c) => ({ name: c.name, round: c.round, count: c.count })));
      setBusy(null);
      if (!r.ok) return setMsg(r.error);
      const fresh = r.blocks.map((b) => ({ ...b, questions: b.questions.map((q) => ({ ...q, weight: defW, seconds: defSec, minScore: defMin, milestone: defMile })) }));
      setPending((l) => l.filter((c) => c.round !== round));
      setEditing(false); // questions are ready: fold the Describe card
      // take HR to what was just written: the first new type of their own, else the top of the review list
      const target = fresh.find((b) => String(colOf(b)).startsWith("x-"))?.id;
      setTimeout(() => {
        const el = (target ? document.querySelector(`[data-block="${target}"]`) : document.querySelector("[data-block]")) as HTMLElement | null;
        if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        el.classList.add("ring-4", "ring-brand-300");
        setTimeout(() => el.classList.remove("ring-4", "ring-brand-300"), 2500);
      }, 200);
      setBlocks((cur) => {
        const newCols = new Set(fresh.map((b) => colOf(b)));
        const mineCustom = cur.filter((b) => !b.x && b.round === round && String(colOf(b)).startsWith("x-") && !newCols.has(colOf(b))); // types HR added earlier stay
        const tech = cur.filter((b) => !b.x && b.round === "technical");
        const hr = cur.filter((b) => !b.x && b.round === "hr");
        return [...(round === "technical" ? [...fresh, ...mineCustom] : tech), ...(round === "hr" ? [...fresh, ...mineCustom] : hr), ...cur.filter((b) => b.x)];
      });
    });
  }
  useEffect(() => {
    if (ran.current[roundKey] || brief.trim()) return;
    ran.current[roundKey] = true;
    setBriefBusy(true); // first time a round is open: the AI writes a short description of the questions it needs
    const set = roundKey === "hr" ? setBriefH : setBriefT;
    void suggestBriefFor(id, roundKey).then((r) => { if (r.ok) set((cur) => cur.trim() || r.brief); }).finally(() => setBriefBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey]);

  // An added round (3, 4 ...) gets the same AI writer as Rounds 1 and 2: describe it, choose how many, press Generate.
  const [xBrief, setXBrief] = useState<Record<string, string>>({});
  const [xCount, setXCount] = useState<Record<string, number>>({});
  const [xBusy, setXBusy] = useState<string | null>(null);
  const [xMsg, setXMsg] = useState("");
  function generateExtra(xid: string, roundName: string) {
    setXMsg("");
    const n = xCount[xid] ?? 5;
    setXBusy(xid);
    start(async () => {
      const st = await saveQuestionSettings(id, { minScore: defMin, seconds: defSec, weight: defW, level, applyAll: false });
      if (!st.ok) { setXBusy(null); return setXMsg(st.error); }
      const only: Plan = { skill: 0, tech: n, role: 0, hr: 0, culture: 0, problem: 0 };
      const brief = `${roundName ? `This is the "${roundName}" round. ` : ""}${xBrief[xid] ?? ""}`.trim();
      const r = await suggestBlocksFor(id, only, brief, []);
      setXBusy(null);
      if (!r.ok) return setXMsg(r.error);
      const qs = r.blocks.flatMap((b) => b.questions).slice(0, n).map((q) => ({ ...q, weight: defW, seconds: defSec, minScore: defMin, milestone: defMile }));
      if (!qs.length) return setXMsg("The AI wrote no questions. Try describing the round a little more.");
      const nb: EBlock = { id: uid(), name: "Questions", round: "technical", x: xid, questions: qs };
      setBlocks((cur) => [...cur.filter((b) => b.x !== xid), nb]);
    });
  }
  const patchBlock = (bid: string, f: (b: EBlock) => EBlock) => setBlocks((bs) => bs.map((b) => (b.id === bid ? f(b) : b)));
  const patchQ = (bid: string, qid: string, p: Partial<QItem>) => patchBlock(bid, (b) => ({ ...b, questions: b.questions.map((q) => (q.id === qid ? { ...q, ...p } : q)) }));

  // Drag and drop: take the question out of its block and put it before `beforeId` (or at the end) of any block, in either round.
  function drop(toBlock: string, beforeId: string | null) {
    const qid = drag.current?.qid;
    drag.current = null;
    setOver(null);
    if (!qid || qid === beforeId) return;
    setBlocks((bs) => {
      const q = bs.flatMap((b) => b.questions).find((x) => x.id === qid);
      if (!q) return bs;
      const without = bs.map((b) => ({ ...b, questions: b.questions.filter((x) => x.id !== qid) }));
      return without.map((b) => {
        if (b.id !== toBlock) return b;
        const at = beforeId ? b.questions.findIndex((x) => x.id === beforeId) : -1;
        const qs = [...b.questions];
        qs.splice(at < 0 ? qs.length : at, 0, q);
        return { ...b, questions: qs };
      });
    });
  }

  // Whole blocks move up and down too: only among the blocks shown together (same round, same group like Skill-based / Technical).
  const sameList = (a: EBlock, b: EBlock) => (a.x ?? null) === (b.x ?? null) && a.round === b.round && colOf(a) === colOf(b);
  function moveBlock(id: string, dir: -1 | 1) {
    setBlocks((bs) => {
      const i = bs.findIndex((x) => x.id === id);
      if (i < 0) return bs;
      let j = i + dir;
      while (j >= 0 && j < bs.length && !sameList(bs[i], bs[j])) j += dir;
      if (j < 0 || j >= bs.length) return bs;
      const next = [...bs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }
  function dropBlock(beforeId: string) {
    const id = blockDrag.current;
    blockDrag.current = null;
    setOverBlock(null);
    if (!id || id === beforeId) return;
    setBlocks((bs) => {
      const from = bs.find((x) => x.id === id);
      const to = bs.find((x) => x.id === beforeId);
      if (!from || !to || !sameList(from, to)) return bs;
      const rest = bs.filter((x) => x.id !== id);
      const at = rest.findIndex((x) => x.id === beforeId);
      rest.splice(at, 0, from);
      return rest;
    });
  }

  // The groups of a round (Skill-based, Technical, ...) can be put in any order: the order follows the first block of each group.
  const groupDrag = useRef<{ round: Round; col: BlockGroup } | null>(null);
  const [overGroup, setOverGroup] = useState<string | null>(null);
  function groupOrder(round: Round): { id: BlockGroup; title: string }[] {
    const first = (c: BlockGroup) => { const i = blocks.findIndex((b) => !b.x && b.round === round && colOf(b) === c); return i < 0 ? Infinity : i; };
    return GROUPS[round].map((g, d) => ({ g, d })).sort((a, b) => (first(a.g.id) === first(b.g.id) ? a.d - b.d : first(a.g.id) - first(b.g.id))).map((x) => x.g);
  }
  /** Puts group `col` at position `to` of the round's groups, by re-ordering the blocks of that round (other rounds stay where they are). */
  function placeGroup(round: Round, col: BlockGroup, to: number) {
    setBlocks((bs) => {
      const order = groupOrder(round).map((g) => g.id).filter((c) => bs.some((b) => !b.x && b.round === round && colOf(b) === c));
      const from = order.indexOf(col);
      if (from < 0) return bs;
      order.splice(from, 1);
      order.splice(Math.max(0, Math.min(order.length, to)), 0, col);
      const mine = bs.filter((b) => !b.x && b.round === round).sort((a, b) => order.indexOf(colOf(a)) - order.indexOf(colOf(b)));
      let k = 0;
      return bs.map((b) => (!b.x && b.round === round ? mine[k++] : b));
    });
  }
  const moveGroup = (round: Round, col: BlockGroup, dir: -1 | 1) => {
    const order = groupOrder(round).map((g) => g.id).filter((c) => blocks.some((b) => !b.x && b.round === round && colOf(b) === c));
    const i = order.indexOf(col);
    if (i >= 0) placeGroup(round, col, i + dir);
  };
  function dropGroup(round: Round, beforeCol: BlockGroup) {
    const g = groupDrag.current;
    groupDrag.current = null;
    setOverGroup(null);
    if (!g || g.round !== round || g.col === beforeCol) return;
    const order = groupOrder(round).map((x) => x.id).filter((c) => blocks.some((b) => !b.x && b.round === round && colOf(b) === c));
    const at = order.indexOf(beforeCol);
    placeGroup(round, g.col, at < 0 ? order.length : at > order.indexOf(g.col) ? at - 1 : at);
  }

  /** Opens the round the question is in, scrolls to the field and puts the cursor in it, so HR never has to search for what is missing. */
  function goTo(b: EBlock, attr: "data-q-text" | "data-q-min", qid: string) {
    setActive(b.x ?? b.round);
    window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[${attr}="${qid}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
    }, 120);
  }

  const [editing, setEditing] = useState(false); // the Describe card folds away once the open round has questions; "Edit" opens it again
  const [showMin, setShowMin] = useState(false); // after a failed save: mark the questions that still have no minimum score

  // The bottom button follows the rounds bar: Round 1 → Round 2 → … and only the last round goes on to the Interview Flow.
  const order = ["technical", "hr", ...extra.map((x) => x.id)];
  const at = Math.max(0, order.indexOf(active));
  const isLast = at >= order.length - 1;
  const nextLabel = isLast ? "Interview Flow" : `Round ${at + 2}`;
  const isExtra = active !== "technical" && active !== "hr";
  const hasBlocks = blocks.some((b) => (b.x ?? b.round) === active); // nothing is shown for a round until its questions are written
  const showReview = isExtra || (hasBlocks && !editing); // while Describe and settings are open, the questions wait: they come back after Update
  const open = !hasBlocks || editing;
  const applyAll = () => {
    setBlocks((bs) => bs.map((b) => ({ ...b, questions: b.questions.map((q) => ({ ...q, minScore: defMin, seconds: defSec, weight: defW, milestone: defMile })) })));
    setNote("Applied to every question. Save to keep it.");
  };
  function addQuestion(bid: string, afterId?: string) {
    const q = mkQ();
    patchBlock(bid, (b) => {
      const at = afterId ? b.questions.findIndex((x) => x.id === afterId) : -1;
      const qs = [...b.questions];
      qs.splice(at < 0 ? qs.length : at + 1, 0, q); // right under the question it was added from
      return { ...b, questions: qs };
    });
    window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-q-text="${q.id}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
    }, 80);
  }

  function save() {
    setMsg("");
    // Moving on to the next round only needs this round to be complete; the last round checks everything.
    const scope = isLast ? blocks : blocks.filter((b) => (b.x ?? b.round) === active);
    if (isLast ? !blocks.some((b) => !b.x && b.questions.length) : active === "technical" && !scope.some((b) => b.questions.length)) return setMsg("Add at least one question in this round first.");
    const blank = scope.flatMap((b) => b.questions.filter((q) => q.text.trim().length < 3).map((q) => ({ b, q })))[0];
    if (blank) {
      goTo(blank.b, "data-q-text", blank.q.id);
      return setMsg("This question is empty. Type it, or delete it.");
    }
    const missing = scope.flatMap((b) => b.questions.filter((q) => q.minScore === null).map((q) => ({ b, q })));
    if (missing.length) {
      setShowMin(true);
      goTo(missing[0].b, "data-q-min", missing[0].q.id); // takes HR to the first empty one
      return setMsg(`Set the minimum score (/10) here first. ${missing.length} question${missing.length === 1 ? " is" : "s are"} still empty.`);
    }
    setBusy("save");
    start(async () => {
      const filled = await fillAnswers(blocks); // any question still without an answer gets one from the AI
      const strip = ({ x: _x, ...b }: EBlock): QBlock => b; // eslint-disable-line @typescript-eslint/no-unused-vars
      const r = await saveBlocks(id, filled.filter((b) => !b.x).map(strip), defMin, { defaultSeconds: defSec, defaultWeight: defW, defaultLevel: level, questionBrief: briefT, questionBriefHr: briefH, roundNames: rname, extraRounds: extra.map((x) => ({ ...x, mustAsk: [], blocks: filled.filter((b) => b.x === x.id).map(strip) })) });
      setBusy(null);
      if (!r.ok) return setMsg(r.error);
      if (isLast) return router.push(`/hr/positions/${id}/process`);
      setActive(order[at + 1]); // saved: on to the next round, the page stays where it is
    });
  }

  /** Marks a type to be written on the next "Update questions" (nothing is written yet). */
  function addCustom(pick?: string) {
    const name = (pick ?? customName).trim().slice(0, 60);
    if (name.length < 2) return;
    const round: Round = active === "hr" ? "hr" : "technical";
    setPending((l) => (l.some((x) => x.round === round && x.name.toLowerCase() === name.toLowerCase()) ? l : [...l, { id: uid(), name, count: Math.max(1, Math.min(12, customCount)), round }]));
    setCustomName(""); setIdeas((l) => l.filter((x) => x !== name)); setCustomMsg("");
  }

  const seq = new Map<string, number>(); // question id → its number inside its own block (1, 2, 3 … in every block)
  blocks.forEach((b) => b.questions.forEach((q, i) => seq.set(q.id, i + 1)));

  /** Round 1 and Round 2 are each shown as a few groups, every group with its own "Add block below". */
  // plus one group of its own for every type HR made up (same drag, move up/down and "Add block below" as the others)
  const customGroups = (round: Round) => {
    const out: { id: BlockGroup; title: string }[] = [];
    blocks.forEach((b) => { const c = colOf(b); if (!b.x && b.round === round && String(c).startsWith("x-") && !out.some((o) => o.id === c)) out.push({ id: c, title: b.name }); });
    return out;
  };
  const GROUPS: Record<Round, { id: BlockGroup; title: string }[]> = {
    technical: [{ id: "skill", title: "Skill-based questions" }, { id: "tech", title: "Technical questions" }, { id: "role", title: "Role & responsibility questions" }, ...customGroups("technical")],
    hr: [{ id: "hr", title: "HR screening" }, { id: "culture", title: "Cultural questions" }, { id: "problem", title: "Problem-solving questions" }, ...customGroups("hr")],
  };
  /** Adds a block right after the last block of the same group (Skill-based / Technical in Round 1), so it shows up under that group. */
  const addBelow = (round: Round, col?: BlockGroup) => (
    <button
      type="button"
      onClick={() =>
        setBlocks((bs) => {
          const nb: QBlock = { id: uid(), name: "New block", round, ...(col ? { col } : {}), questions: [mkQ()] };
          let at = -1;
          bs.forEach((x, i) => { if (!x.x && x.round === round && (!col || colOf(x) === col)) at = i; });
          return at < 0 ? [...bs, nb] : [...bs.slice(0, at + 1), nb, ...bs.slice(at + 1)];
        })
      }
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-50 px-3.5 py-2 text-sm font-semibold text-brand-700 transition hover:bg-brand-100"
    >
      <span className="text-base leading-none">+</span> Add block below
    </button>
  );

  const renderBlock = (b: EBlock) => (
                <div
                  key={b.id}
                  data-block={b.id}
                  onDragOver={(e) => { if (blockDrag.current) { e.preventDefault(); setOverBlock(b.id); } }}
                  onDrop={(e) => { if (blockDrag.current) { e.preventDefault(); e.stopPropagation(); dropBlock(b.id); } }}
                  className={`overflow-hidden rounded-2xl border bg-white shadow-sm transition ${overBlock === b.id ? "border-brand-500 ring-4 ring-brand-100" : "border-brand-100"}`}
                >
                  <div className="flex items-center gap-3 border-b border-brand-100/70 bg-brand-50/40 px-4 py-3">
                    <span
                      draggable
                      onDragStart={(e) => { blockDrag.current = b.id; e.dataTransfer.effectAllowed = "move"; const card = (e.currentTarget as HTMLElement).closest("[data-block]") as HTMLElement | null; if (card) e.dataTransfer.setDragImage(card, 20, 20); }}
                      onDragEnd={() => { blockDrag.current = null; setOverBlock(null); }}
                      title="Drag to move this whole block" aria-label="Drag to move this whole block"
                      className="shrink-0 cursor-grab select-none rounded-md px-1.5 py-1 text-lg leading-none text-ink/35 hover:bg-white hover:text-brand-600 active:cursor-grabbing"
                    >⋮⋮</span>
                    <input value={b.name} onChange={(e) => patchBlock(b.id, (x) => ({ ...x, name: e.target.value.slice(0, 60) }))} aria-label="Block name" className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-base font-bold outline-none hover:border-ink/15 focus:border-brand-500 focus:bg-white" />
                    <span className="shrink-0 text-xs text-ink/45">{b.questions.length} {b.questions.length === 1 ? "question" : "questions"}</span>
                    <span className="inline-flex shrink-0 overflow-hidden rounded-lg border border-ink/15 bg-white">
                      <button type="button" onClick={() => moveBlock(b.id, -1)} className="px-2 py-1 text-sm font-bold text-ink/60 hover:bg-brand-50 hover:text-brand-700" title="Move this block up" aria-label="Move this block up">↑</button>
                      <button type="button" onClick={() => moveBlock(b.id, 1)} className="border-l border-ink/15 px-2 py-1 text-sm font-bold text-ink/60 hover:bg-brand-50 hover:text-brand-700" title="Move this block down" aria-label="Move this block down">↓</button>
                    </span>
                    <button type="button" onClick={() => setBlocks((bs) => bs.filter((x) => x.id !== b.id))} className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50" title="Removes this group and all questions inside it">Delete this block</button>
                  </div>
                  <div
                    className="space-y-3 p-4"
                    onDragOver={(e) => { if (drag.current) { e.preventDefault(); setOver(`end:${b.id}`); } }}
                    onDrop={(e) => { e.preventDefault(); drop(b.id, null); }}
                  >
                    {b.questions.map((q) => (
                      <div
                        key={q.id}
                        data-q
                        onDragOver={(e) => { if (drag.current) { e.preventDefault(); e.stopPropagation(); setOver(q.id); } }}
                        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); drop(b.id, q.id); }}
                        className={`rounded-xl border bg-slate-50/60 p-3.5 transition ${over === q.id ? "border-brand-500 ring-2 ring-brand-200" : "border-ink/10"}`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex shrink-0 flex-col items-center gap-1.5">
                            <span className="grid h-7 min-w-7 place-items-center rounded-full bg-brand-600 px-1.5 text-xs font-bold text-white" title="Question number in this block">{seq.get(q.id)}</span>
                            <span
                              draggable
                              onDragStart={(e) => { drag.current = { qid: q.id }; e.dataTransfer.effectAllowed = "move"; const card = (e.currentTarget as HTMLElement).closest("[data-q]"); if (card) e.dataTransfer.setDragImage(card, 12, 12); }}
                              onDragEnd={() => { drag.current = null; setOver(null); }}
                              className="cursor-grab select-none rounded px-1 text-base leading-none text-ink/35 hover:bg-white hover:text-ink/70 active:cursor-grabbing"
                              title="Drag to move" aria-label="Drag to move this question"
                            >⋮⋮</span>
                          </div>
                          <div className="min-w-0 flex-1 space-y-2.5">
                            <label className="grid gap-x-3 gap-y-1 sm:grid-cols-[6.5rem_1fr] sm:items-start"><span className={`${small} sm:pt-2.5`}>Question</span>
                              <span className="block"><textarea data-q-text={q.id} value={q.text} rows={2} onChange={(e) => patchQ(b.id, q.id, { text: e.target.value })} onBlur={() => { if (q.text.trim().length >= 3 && freshQ.current.has(q.id)) { freshQ.current.delete(q.id); if (!rp) { void rephrase(b.id, q.id, q.text); return; } } if (q.text.trim().length >= 3 && !q.answer.trim() && !writing.has(q.id)) void fillAnswers(blocks); }} placeholder="Type the question" className={`${field} resize-none`} />
                                {added.has(q.id) && <button type="button" onClick={() => void rephrase(b.id, q.id, q.text)} title={q.text.trim().length < 3 ? "No question yet? The AI writes one for this block" : "Rewrite this question with AI"} className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 transition hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-brand-50"><span aria-hidden>✦</span> {q.text.trim().length < 3 ? "Write with AI" : "Rephrase with AI"}</button>}</span></label>
                            <div className="grid gap-x-3 gap-y-1 sm:grid-cols-[6.5rem_1fr] sm:items-start"><span className={`${small} sm:pt-2.5`}>Survey form type<Info title="Survey form">Used when this round is a survey form. Objective = the candidate picks one option and it is marked from your answer key. Written = the candidate types an answer and the AI marks it.</Info></span>
                              <div className="grid gap-2">
                                <select value={q.type === "mcq" ? "mcq" : "text"} onChange={(e) => patchQ(b.id, q.id, e.target.value === "mcq" ? { type: "mcq", options: q.options?.length ? q.options : ["", "", "", ""], correct: q.correct ?? 0 } : { type: "text" })} className={`${field} sm:max-w-[14rem]`}><option value="text">Written answer</option><option value="mcq">Objective (pick one)</option></select>
                                {q.type === "mcq" && (
                                  <div className="grid gap-1.5">
                                    {(q.options ?? []).map((o, i) => (
                                      <label key={i} className="flex items-center gap-2 text-sm">
                                        <input type="radio" name={`ok-${q.id}`} checked={(q.correct ?? 0) === i} onChange={() => patchQ(b.id, q.id, { correct: i })} className="h-4 w-4 accent-brand-600" aria-label={`Option ${String.fromCharCode(65 + i)} is the right answer`} />
                                        <span className="w-4 text-ink/50">{String.fromCharCode(65 + i)}</span>
                                        <input value={o} onChange={(e) => patchQ(b.id, q.id, { options: (q.options ?? []).map((x, j) => (j === i ? e.target.value : x)) })} placeholder={`Option ${String.fromCharCode(65 + i)}`} className={field} />
                                      </label>
                                    ))}
                                    <p className="text-xs text-ink/50">Tick the right answer. Candidates never see which one it is.</p>
                                  </div>
                                )}
                              </div>
                            </div>
                            <label className="grid gap-x-3 gap-y-1 sm:grid-cols-[6.5rem_1fr] sm:items-start"><span className={`${small} sm:pt-2.5`}>Possible answer</span>
                              <textarea value={q.answer} rows={3} onChange={(e) => patchQ(b.id, q.id, { answer: e.target.value })} placeholder={writing.has(q.id) ? "Writing the answer…" : "Type the question first; the answer is filled in for you."} className={`${field} resize-none`} /></label>
                            <div className="flex flex-wrap items-end gap-4">
                              <label className="block"><span className={small}>Weight</span>
                                <input type="number" min={1} max={100} value={q.weight} onChange={(e) => patchQ(b.id, q.id, { weight: Math.max(1, Math.min(100, Math.round(Number(e.target.value) || 1))) })} className={`${field} mt-1 w-24`} /></label>
                              <label className="block"><span className={small}>Time (min)</span>
                                <input type="number" min={0.5} max={15} step={0.5} value={(q.seconds ?? 120) / 60} onChange={(e) => patchQ(b.id, q.id, { seconds: Math.round(Math.max(0.5, Math.min(15, Number(e.target.value) || 2)) * 60) })} className={`${field} mt-1 w-24`} /></label>
                              <label className="block"><span className={small}>Min score /10</span>
                                <input data-q-min={q.id} type="number" min={0} max={10} step={0.5} value={q.minScore ?? ""} placeholder="Set" aria-invalid={showMin && q.minScore === null} onChange={(e) => patchQ(b.id, q.id, { minScore: e.target.value === "" ? null : Math.max(0, Math.min(10, Number(e.target.value))) })} className={`${field} mt-1 w-28 ${showMin && q.minScore === null ? "!border-red-500 ring-2 ring-red-200" : ""}`} /></label>
                              <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm font-medium">
                                <input type="checkbox" checked={q.milestone} onChange={(e) => patchQ(b.id, q.id, { milestone: e.target.checked })} className="h-4 w-4 accent-brand-600" />
                                Milestone question
                              </label>
                              {q.milestone && (
                                <label className="block"><span className={small}>If the score is below the minimum</span>
                                  <select value={q.onFail} onChange={(e) => patchQ(b.id, q.id, { onFail: e.target.value === "review" ? "review" : "reject" })} className={`${field} mt-1`}>
                                    <option value="reject">Reject the applicant</option>
                                    <option value="review">Leave it for HR to decide</option>
                                  </select></label>
                              )}
                              <span className="ml-auto flex items-center gap-3 pb-2">
                                <button type="button" onClick={() => addQuestion(b.id, q.id)} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"><span className="grid h-4 w-4 place-items-center rounded-full bg-brand-600 text-[11px] leading-none text-white">+</span> Add question</button>
                                <button type="button" onClick={() => patchBlock(b.id, (x) => ({ ...x, questions: x.questions.filter((y) => y.id !== q.id) }))} className="text-xs font-semibold text-red-600 hover:underline">Delete</button>
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                    {b.questions.length === 0 && (
                      <button type="button" onClick={() => addQuestion(b.id)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"><span className="grid h-5 w-5 place-items-center rounded-full bg-brand-600 text-sm leading-none text-white">+</span> Add question</button>
                    )}
                    {over === `end:${b.id}` && <p className="rounded-lg bg-brand-50 px-3 py-1.5 text-xs text-brand-700 ring-2 ring-brand-200">Drop here to move to the end</p>}
                  </div>
                </div>
  );

  return (
    <div className="mt-6 flex flex-col gap-8">
      <nav aria-label="Interview rounds" className="rounded-2xl border border-brand-100 bg-white px-4 py-3.5 shadow-sm">
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-3 text-sm">
          {[
            { id: "technical", label: rname.technical || "Skill Showcase" },
            { id: "hr", label: rname.hr || "Discovery Call" },
            ...extra.map((x) => ({ id: x.id, label: x.name || "New round" })),
          ].map((r, i, all) => (
            <li key={r.id} className="flex items-center gap-2">
              <button type="button" onClick={() => setActive(r.id)} aria-current={active === r.id} className={`inline-flex items-center gap-2.5 rounded-xl px-4 py-2 font-semibold transition ${active === r.id ? "bg-brand-600 text-white shadow-md shadow-brand-600/30" : "bg-slate-50 text-ink/65 ring-1 ring-ink/10 hover:bg-brand-50 hover:ring-brand-300"}`}>
                <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${active === r.id ? "bg-white/25" : "bg-brand-100 text-brand-700"}`}>{i + 1}</span>
                <span className="text-left leading-tight"><span className={`block text-[10px] font-bold uppercase tracking-wide ${active === r.id ? "text-white/75" : "text-ink/40"}`}>Round {i + 1}</span>{r.label}</span>
              </button>
              {(i < all.length - 1 || extra.length < 5) && (() => {
                const at = all.findIndex((x) => x.id === active);
                const cls = i < at ? "text-brand-500" : i === at ? "text-brand-600 [animation:arrow-nudge_1.1s_ease-in-out_infinite]" : "text-brand-200"; // done: solid, the open round: moving towards the next, later: faded
                return <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${cls}`}><path d="M4 12h15m-6-6 6 6-6 6" /></svg>;
              })()}
            </li>
          ))}
          {extra.length < 5 && (
            <li>
              <button type="button" onClick={() => { const id = `r${Date.now().toString(36)}`; setExtra((l) => [...l, { id, name: "", minutes: 20, questions: 6, passMark: 6, mode: "video", inviteDays: 1, focus: [], mustAsk: [] }]); setBlocks((bs) => [...bs, { id: uid(), name: "Questions", round: "technical", x: id, questions: [mkQ()] }]); setActive(id); }} className="inline-flex items-center gap-2 rounded-xl border-2 border-dashed border-brand-300 bg-brand-50/50 px-4 py-2.5 font-semibold text-brand-700 transition hover:bg-brand-50">
                <span className="text-base leading-none">+</span> Add round
              </button>
            </li>
          )}
        </ol>
      </nav>

      {!isExtra && modes[roundKey] === "form" && (
        <div className={hasBlocks ? "order-2" : ""}>
          <SurveyWriter key={roundKey} id={id} round={roundKey} level={level} roundName={rname[roundKey]} have={blocks.some((b) => !b.x && b.round === roundKey && b.questions.length > 0)} settingsHref={`/hr/positions/${id}/process`} onWrite={(fresh) => {
            // one mixed list (objective and written together) in the round's own group, so it shows under "Technical questions" / "HR screening"
            const o = fresh.flatMap((b) => b.questions.filter((q) => q.type === "mcq")), w = fresh.flatMap((b) => b.questions.filter((q) => q.type !== "mcq"));
            const mixed: QItem[] = [];
            for (let i = 0; i < Math.max(o.length, w.length); i++) { if (o[i]) mixed.push(o[i]); if (w[i]) mixed.push(w[i]); }
            const nb: EBlock = { id: uid(), name: roundKey === "hr" ? "HR screening" : "Technical questions", round: roundKey, col: roundKey === "hr" ? "hr" : "tech", questions: mixed.map((q) => ({ ...q, weight: q.type === "mcq" ? 5 : 15, seconds: q.type === "mcq" ? 60 : 180, minScore: defMin, milestone: false })) };
            setBlocks((cur) => [...cur.filter((b) => b.x || b.round !== roundKey), nb]);
          }} />
        </div>
      )}
      <section hidden={isExtra || modes[roundKey] === "form"} className={`overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-sm ${hasBlocks ? "order-2" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600" aria-hidden>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" /></svg>
            </span>
            <div>
              <h2 className="text-lg font-bold leading-tight">Round {active === "hr" ? 2 : 1} · {rname[active === "hr" ? "hr" : "technical"] || (active === "hr" ? "Discovery Call" : "Skill Showcase")}</h2>
              <p className="text-sm text-ink/55">{hasBlocks ? "Questions are ready below. Open this to change the description or the settings, or to write them again." : "Tell the AI what to ask and set the values. Then write the questions."}</p>
            </div>
          </div>
          {hasBlocks && (<button type="button" onClick={() => setEditing((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl border border-brand-300 bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700 transition hover:bg-brand-100">{editing ? "Close" : "✎ Edit"}</button>)}
        </div>
        {!open && (
          <div className="flex flex-wrap items-center gap-2 border-t border-brand-100/70 bg-slate-50/50 px-5 py-3 text-xs font-medium text-ink/65 sm:px-6">
            <span className="rounded-full bg-white px-2.5 py-1 ring-1 ring-ink/10">Level: <b className="capitalize text-ink">{level}</b></span>
            <span className="rounded-full bg-white px-2.5 py-1 ring-1 ring-ink/10">Min score: <b className="text-ink">{defMin}/10</b></span>
            <span className="rounded-full bg-white px-2.5 py-1 ring-1 ring-ink/10">Time: <b className="text-ink">{defSec / 60} min</b></span>
            <span className="rounded-full bg-white px-2.5 py-1 ring-1 ring-ink/10">Weight: <b className="text-ink">{defW}</b></span>
          </div>
        )}
        {open && (
          <div className="space-y-6 border-t border-brand-100/70 p-5 sm:p-6">
            <label className="block">
              <span className="text-sm font-semibold text-ink/80">Describe the questions<Info title="Describe the questions">Tell the AI what to ask: topics, tools and style.</Info></span>
              <textarea value={briefBusy && !brief ? "" : brief} onChange={(e) => setBrief(e.target.value.slice(0, 800))} rows={3} placeholder={briefBusy ? "Writing a description from your JD…" : "e.g. Practical questions on Figma, Photoshop and brand design for a designer with 0–3 years of experience; ask for portfolio examples."} className={`${field} mt-1.5 resize-y`} />
            </label>

            <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-xl border border-ink/10 bg-slate-50/60 p-4">
                <p className="text-sm font-semibold text-ink/80">How many questions of each type?<Info title="Question counts">How many questions of each type. Set 0 to skip a type.</Info></p>
                <ul className="mt-3 space-y-2.5">
                  {(PLAN_ROWS.find((r) => r.round === (active === "hr" ? "hr" : "technical"))?.items ?? []).map((it) => (
                    <li key={it.id} className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium">{it.label}<Info title={it.label}>{it.tip}</Info></span>
                      <span className="inline-flex items-center overflow-hidden rounded-lg border border-ink/15 bg-white">
                        <button type="button" aria-label={`Fewer ${it.label}`} onClick={() => setPlan((p) => ({ ...p, [it.id]: Math.max(0, p[it.id] - 1) }))} className="h-8 w-8 text-lg leading-none text-ink/60 transition hover:bg-brand-50 hover:text-brand-700">−</button>
                        <input type="number" min={0} max={12} value={plan[it.id]} onChange={(e) => setPlan((p) => ({ ...p, [it.id]: Math.max(0, Math.min(12, Math.round(Number(e.target.value) || 0))) }))} aria-label={`Number of ${it.label}`} className="h-8 w-11 border-x border-ink/10 text-center text-sm font-semibold outline-none" />
                        <button type="button" aria-label={`More ${it.label}`} onClick={() => setPlan((p) => ({ ...p, [it.id]: Math.min(12, p[it.id] + 1) }))} className="h-8 w-8 text-lg leading-none text-ink/60 transition hover:bg-brand-50 hover:text-brand-700">+</button>
                      </span>
                    </li>
                  ))}
                </ul>
                {pending.some((c) => c.round === (active === "hr" ? "hr" : "technical")) && (
                  <ul className="mt-2 space-y-1.5 border-t border-dashed border-ink/15 pt-2">
                    {pending.filter((c) => c.round === (active === "hr" ? "hr" : "technical")).map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium"><span className="truncate">{c.name}</span><span className="shrink-0 rounded bg-amber-100 px-1.5 py-px text-[9px] font-bold uppercase text-amber-700">new</span><button type="button" onClick={() => setPending((l) => l.filter((x) => x.id !== c.id))} aria-label={`Remove ${c.name}`} title="Remove" className="shrink-0 rounded px-1 text-[11px] text-ink/35 transition hover:bg-rose-50 hover:text-rose-600">✕</button></span>
                        <span className="inline-flex shrink-0 items-center overflow-hidden rounded-md border border-ink/15 bg-white">
                          <button type="button" aria-label={`Fewer ${c.name}`} onClick={() => setPending((l) => l.map((x) => (x.id === c.id ? { ...x, count: Math.max(1, x.count - 1) } : x)))} className="h-7 w-7 text-base leading-none text-ink/60 transition hover:bg-brand-50">−</button>
                          <span className="w-8 text-center text-[13px] font-semibold">{c.count}</span>
                          <button type="button" aria-label={`More ${c.name}`} onClick={() => setPending((l) => l.map((x) => (x.id === c.id ? { ...x, count: Math.min(12, x.count + 1) } : x)))} className="h-7 w-7 text-base leading-none text-ink/60 transition hover:bg-brand-50">+</button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-3 rounded-lg border border-dashed border-ink/20 bg-white/70 p-2.5">
                  <div className="flex items-center gap-1.5">
                    <input value={customName} onChange={(e) => setCustomName(e.target.value.slice(0, 60))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }} placeholder="Your own type, e.g. Sales scenarios" aria-label="Name of a new question type" className="h-8 min-w-0 flex-1 rounded-md border border-ink/15 bg-white px-2.5 text-[13px] outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-100" />
                    <span className="inline-flex shrink-0 items-center overflow-hidden rounded-md border border-ink/15 bg-white" title="How many questions to write">
                      <button type="button" aria-label="Fewer questions" onClick={() => setCustomCount((n) => Math.max(1, n - 1))} className="h-8 w-6 text-base leading-none text-ink/60 transition hover:bg-brand-50">−</button>
                      <span className="w-6 text-center text-[13px] font-semibold" aria-label="How many questions for the new type">{customCount}</span>
                      <button type="button" aria-label="More questions" onClick={() => setCustomCount((n) => Math.min(12, n + 1))} className="h-8 w-6 text-base leading-none text-ink/60 transition hover:bg-brand-50">+</button>
                    </span>
                    <button type="button" onClick={() => addCustom()} disabled={customName.trim().length < 2} className="h-8 shrink-0 rounded-md bg-brand-600 px-2.5 text-xs font-bold text-white transition hover:bg-brand-700 disabled:opacity-35">Add</button>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-ink/45">Marks the type. Its questions are written when you press <b>Update questions</b>.</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    <button type="button" onClick={() => void suggestTypes()} disabled={ideasBusy} className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-700 transition hover:bg-brand-100 disabled:opacity-50">{ideasBusy ? "Thinking…" : "✨ Suggest"}</button>
                    {ideas.map((n) => <button key={n} type="button" onClick={() => addCustom(n)} className="rounded-full border border-ink/15 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-ink/70 transition hover:border-brand-300 hover:bg-brand-50">+ {n}</button>)}
                  </div>
                  {customMsg && <p className="mt-1.5 text-[11px] text-rose-600">{customMsg}</p>}
                </div>
              </div>

              <div className="rounded-xl border border-ink/10 bg-slate-50/60 p-4">
                <p className="text-sm font-semibold text-ink/80">Question settings<Info title="Question settings">New questions start with these values. You can change each one later.</Info></p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="block"><span className={small}>Level<Info title="Question level">How hard the questions are, for the whole job.</Info></span>
                    <select value={level} onChange={(e) => setLevel(e.target.value as "easy" | "medium" | "hard")} className={`${field} mt-1`}>
                      <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
                    </select></label>
                  <label className="block"><span className={small}>Min score (0–10)<Info title="Minimum score">The lowest score out of 10 an answer needs to pass.</Info></span>
                    <input inputMode="decimal" value={minS} onChange={(e) => setMinS(e.target.value.replace(/[^0-9.]/g, "").slice(0, 4))} onFocus={(e) => e.currentTarget.select()} className={`${field} mt-1`} /></label>
                  <label className="block"><span className={small}>Time per question (min)<Info title="Time per question">Minutes the candidate gets for one question.</Info></span>
                    <input inputMode="decimal" value={timeS} onChange={(e) => setTimeS(e.target.value.replace(/[^0-9.]/g, "").slice(0, 4))} onFocus={(e) => e.currentTarget.select()} className={`${field} mt-1`} /></label>
                  <label className="block"><span className={small}>Weight (1–100)<Info title="Weight">Higher weight counts more in the total score.</Info></span>
                    <input inputMode="numeric" value={wS} onChange={(e) => setWS(e.target.value.replace(/\D/g, "").slice(0, 3))} onFocus={(e) => e.currentTarget.select()} className={`${field} mt-1`} /></label>
                </div>
                <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-lg bg-white px-3 py-2.5 ring-1 ring-ink/10">
                  <input type="checkbox" checked={defMile} onChange={(e) => setDefMile(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
                  <span className="text-sm font-medium">Make new questions milestone questions<Info title="Milestone question">A must-pass question: a low score rejects the candidate.</Info>
                    <span className="block text-xs font-normal text-ink/50">Keep this off for most questions. Tick it only for must-pass ones.</span></span>
                </label>
                {hasBlocks && (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <button type="button" onClick={applyAll} className="rounded-lg border border-brand-300 bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50">Apply to all existing questions</button>
                    {note && <span className="text-xs text-emerald-700">{note}</span>}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button type="button" disabled={busy !== null || briefBusy} onClick={generate} className="btn-sheen inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-60">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" /></svg>
                {busy === "ai" ? "Writing questions…" : blocks.some((b) => !b.x && b.round === (active === "hr" ? "hr" : "technical")) ? "Update questions" : "Generate questions"}
              </button>
              {busy === "ai" && <span className="text-sm text-ink/55">Writing the questions and possible answers from your JD. This takes a few seconds.</span>}
              {msg && <span className="text-sm text-red-600">{msg}</span>}
            </div>
          </div>
        )}
      </section>

      {showReview && <div className="order-1"><StepHead title="Review and edit" sub="Change any question or answer. Use “+ Add question” inside a block to add more." /></div>}

      {showReview && (<div className="order-3 space-y-8">


      {(["technical", "hr"] as Round[]).map((round) => {
        const list = blocks.filter((b) => !b.x && b.round === round);
        return (
          <section key={round} hidden={active !== round}>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold">Round {round === "technical" ? 1 : 2} ·</h2>
                  <input value={rname[round]} onChange={(e) => setRname((n) => ({ ...n, [round]: e.target.value }))} maxLength={60} aria-label={`Name of round ${round === "technical" ? 1 : 2}`} title="Click to rename this round" className="w-64 max-w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-lg font-bold outline-none transition hover:border-ink/15 focus:border-brand-500 focus:bg-white focus:ring-4 focus:ring-brand-100" />
                </div>
                <p className="text-xs text-ink/50">{ROUND_TITLE[round].sub}</p>
              </div>
            </div>
            <div className="mt-3 space-y-4">
              {list.length === 0 && <p className="rounded-xl border border-dashed border-ink/20 bg-white p-4 text-sm text-ink/50">No question groups in this round yet. Click “+ Add a block” to start one.</p>}
              {groupOrder(round).map(({ id: col, title }) => {
                const cl = list.filter((b) => colOf(b) === col);
                return (
                  <div
                    key={col}
                    className={`space-y-4 rounded-2xl transition ${overGroup === `${round}:${col}` ? "ring-4 ring-brand-100" : ""}`}
                    onDragOver={(e) => { if (groupDrag.current?.round === round) { e.preventDefault(); setOverGroup(`${round}:${col}`); } }}
                    onDrop={(e) => { if (groupDrag.current?.round === round) { e.preventDefault(); e.stopPropagation(); dropGroup(round, col); } }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {cl.length > 0 && (
                          <span
                            draggable
                            onDragStart={(e) => { groupDrag.current = { round, col }; e.dataTransfer.effectAllowed = "move"; }}
                            onDragEnd={() => { groupDrag.current = null; setOverGroup(null); }}
                            title="Drag to move this whole section" aria-label={`Drag to move ${title}`}
                            className="cursor-grab select-none rounded-md px-1.5 py-1 text-lg leading-none text-ink/35 hover:bg-white hover:text-brand-600 active:cursor-grabbing"
                          >⋮⋮</span>
                        )}
                        <h3 className="text-sm font-bold uppercase tracking-wide text-ink/60">{title}</h3>
                        {cl.length > 0 && (
                          <span className="inline-flex overflow-hidden rounded-lg border border-ink/15 bg-white">
                            <button type="button" onClick={() => moveGroup(round, col, -1)} className="px-2 py-0.5 text-sm font-bold text-ink/60 hover:bg-brand-50 hover:text-brand-700" title="Move this whole section up" aria-label={`Move ${title} up`}>↑</button>
                            <button type="button" onClick={() => moveGroup(round, col, 1)} className="border-l border-ink/15 px-2 py-0.5 text-sm font-bold text-ink/60 hover:bg-brand-50 hover:text-brand-700" title="Move this whole section down" aria-label={`Move ${title} down`}>↓</button>
                          </span>
                        )}
                      </div>
                      {addBelow(round, col)}
                    </div>
                    {cl.length === 0 && <p className="rounded-xl border border-dashed border-ink/20 bg-white p-4 text-sm text-ink/50">No blocks here yet.</p>}
                    {cl.map(renderBlock)}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {extra.map((x, i) => {
        const set = (patch: Partial<ExtraRound>) => setExtra((l) => l.map((y, j) => (j === i ? { ...y, ...patch } : y)));
        return (
          <section key={x.id} hidden={active !== x.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold">Round {i + 3} ·</h2>
                <input value={x.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} placeholder="Type a name for this round" aria-label={`Name of round ${i + 3}`} className="w-64 max-w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-lg font-bold outline-none transition hover:border-ink/15 focus:border-brand-500 focus:bg-white focus:ring-4 focus:ring-brand-100" />
              </div>
              <button type="button" onClick={() => { setExtra((l) => l.filter((_, j) => j !== i)); setBlocks((bs) => bs.filter((b) => b.x !== x.id)); setActive("technical"); }} className="rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50">Remove round</button>
            </div>
            <div className="mt-3 rounded-2xl border border-brand-100 bg-white p-4">
              <h3 className="text-sm font-bold uppercase tracking-wide text-ink/60">Round {i + 3} settings</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block text-sm font-semibold">How it is held
                  <select value={x.mode} onChange={(e) => set({ mode: e.target.value as ExtraRound["mode"] })} className="mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-normal">
                    <option value="video">Video interview</option><option value="phone">Phone call</option><option value="form">Survey form</option>
                  </select>
                </label>
                <label className="block text-sm font-semibold">Passing score (out of 10)
                  <input type="number" min={0} max={10} step={0.5} value={x.passMark} onChange={(e) => set({ passMark: Math.min(10, Math.max(0, Number(e.target.value) || 0)) })} className="mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-normal" />
                </label>
                <label className="block text-sm font-semibold">Minutes
                  <input type="number" min={5} max={120} value={x.minutes} onChange={(e) => set({ minutes: Math.min(120, Math.max(5, Number(e.target.value) || 5)) })} className="mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-normal" />
                </label>
                {i > 0 && <label className="block text-sm font-semibold">Invite sent after the last round
                  <select value={x.inviteDays} onChange={(e) => set({ inviteDays: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-normal">
                    <option value={0}>Right away</option><option value={1}>After 1 day</option><option value={2}>After 2 days</option><option value={3}>After 3 days</option><option value={7}>After 1 week</option>
                  </select>
                </label>}
              </div>
            </div>
            {x.mode === "form" ? (
              <div className="mt-3"><SurveyWriter id={id} roundName={x.name} have={blocks.some((b) => b.x === x.id)} onWrite={(fresh) => setBlocks((cur) => [...cur.filter((b) => b.x !== x.id), ...fresh.map((b): EBlock => ({ ...b, round: "technical", x: x.id, questions: b.questions.map((q) => ({ ...q, weight: q.type === "mcq" ? 5 : 15, seconds: q.type === "mcq" ? 60 : 180, minScore: defMin, milestone: false })) }))])} /></div>
            ) : (
            <div className="mt-3 rounded-2xl border border-brand-100 bg-white p-4">
              <h3 className="text-sm font-bold uppercase tracking-wide text-ink/60">Write the questions with AI</h3>
              <label className="mt-3 block">
                <span className="text-sm font-semibold text-ink/80">Describe the questions<Info title="Describe the questions">Tell the AI what to ask in this round: topics, tools and style.</Info></span>
                <textarea value={xBrief[x.id] ?? ""} onChange={(e) => setXBrief((m) => ({ ...m, [x.id]: e.target.value.slice(0, 800) }))} rows={3} placeholder="e.g. Final round with the hiring manager: leadership, case study and how they handle pressure." className={`${field} mt-1`} />
              </label>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="block"><span className={small}>How many questions<Info title="Question count">How many questions the AI writes for this round.</Info></span>
                  <input type="number" min={1} max={12} value={xCount[x.id] ?? 5} onChange={(e) => setXCount((m) => ({ ...m, [x.id]: Math.max(1, Math.min(12, Math.round(Number(e.target.value) || 1))) }))} className={`${field} mt-1`} /></label>
                <label className="block"><span className={small}>Level<Info title="Question level">How hard the questions are, for the whole job.</Info></span>
                  <select value={level} onChange={(e) => setLevel(e.target.value as "easy" | "medium" | "hard")} className={`${field} mt-1`}>
                    <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
                  </select></label>
                <div className="flex items-end">
                  <button type="button" disabled={xBusy !== null} onClick={() => generateExtra(x.id, x.name)} className="btn-sheen inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                    {xBusy === x.id ? "Writing questions…" : blocks.some((b) => b.x === x.id && b.questions.some((q) => q.text.trim())) ? "Update questions" : "Generate questions"}
                  </button>
                </div>
              </div>
              {xBusy === x.id && <p className="mt-2 text-sm text-ink/55">Writing the questions and possible answers from your JD. This takes a few seconds.</p>}
              {xMsg && <p className="mt-2 text-sm text-red-600">{xMsg}</p>}
            </div>
            )}
            <div className="mt-3 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold uppercase tracking-wide text-ink/60">Questions</h3>
                <button
                  type="button"
                  onClick={() => setBlocks((bs) => {
                    const nb: EBlock = { id: uid(), name: "New block", round: "technical", x: x.id, questions: [mkQ()] };
                    let at = -1;
                    bs.forEach((y, k) => { if (y.x === x.id) at = k; });
                    return at < 0 ? [...bs, nb] : [...bs.slice(0, at + 1), nb, ...bs.slice(at + 1)];
                  })}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-50 px-3.5 py-2 text-sm font-semibold text-brand-700 transition hover:bg-brand-100"
                >
                  <span className="text-base leading-none">+</span> Add block below
                </button>
              </div>
              {blocks.filter((b) => b.x === x.id).length === 0 && <p className="rounded-xl border border-dashed border-ink/20 bg-white p-4 text-sm text-ink/50">No blocks here yet.</p>}
              {blocks.filter((b) => b.x === x.id).map(renderBlock)}
            </div>
          </section>
        );
      })}

      </div>)}

      {blocks.length > 0 && showReview && busy !== "ai" && writing.size === 0 && !rp && (
      <div className="order-4 sticky bottom-4 z-10 flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-brand-100 bg-white/90 p-4 shadow-lg backdrop-blur">
        {msg && <p className="mr-auto text-sm text-red-600">{msg}</p>}
        <button type="button" disabled={busy !== null} onClick={save} className="btn-sheen rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-60">
          {busy === "save" ? "Saving…" : `Save and continue to ${nextLabel} →`}
        </button>
      </div>)}

      {rp && typeof document !== "undefined" && createPortal(
        <div role="dialog" aria-modal="true" aria-label="Rephrase with AI" className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4 backdrop-blur-[2px]" onClick={(e) => { if (e.target === e.currentTarget) setRp(null); }} onKeyDown={(e) => { if (e.key === "Escape") setRp(null); }}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl [animation:fade-in_.15s_ease-out]">
            <div className="flex items-center gap-2"><span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-700">✦</span><h3 className="text-lg font-bold">Rephrase with AI</h3></div>
            {rp.original.trim() && (<><p className="mt-4 text-[11px] font-semibold uppercase tracking-wide text-ink/45">Your question</p>
            <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-ink/70">{rp.original}</p></>)}
            <p className="mt-4 text-[11px] font-semibold uppercase tracking-wide text-brand-700">AI version</p>
            {rp.busy ? (
              <p className="mt-1 flex items-center gap-2 rounded-lg border border-brand-100 bg-brand-50/50 px-3 py-4 text-sm text-ink/60"><span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand-300 border-t-brand-600" /> Rephrasing…</p>
            ) : rp.error ? (
              <p className="mt-1 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{rp.error}</p>
            ) : (
              <textarea value={rp.text} onChange={(e) => setRp({ ...rp, text: e.target.value })} rows={2} aria-label="AI version, you can edit it" className="mt-1 w-full resize-none rounded-lg border border-brand-200 bg-brand-50/40 px-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100" />
            )}
            {!rp.busy && !rp.error && (<>
              <p className="mt-4 text-[11px] font-semibold uppercase tracking-wide text-brand-700">AI possible answer</p>
              <textarea value={rp.answer} onChange={(e) => setRp({ ...rp, answer: e.target.value })} rows={3} aria-label="AI possible answer, you can edit it" className="mt-1 w-full resize-none rounded-lg border border-brand-200 bg-brand-50/40 px-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100" />
            </>)}
            <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
              <button type="button" onClick={() => setRp(null)} className="rounded-xl border border-ink/15 px-4 py-2.5 text-sm font-semibold text-ink/70 hover:border-ink/30">Keep mine</button>
              <button type="button" disabled={rp.busy} onClick={() => void rephrase(rp.bid, rp.qid, rp.original)} className="rounded-xl border border-brand-200 px-4 py-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">Try again</button>
              <button type="button" disabled={rp.busy || !rp.text.trim()} onClick={() => { patchQ(rp.bid, rp.qid, { text: rp.text.trim(), answer: rp.answer.trim() }); setRp(null); }} className="rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50">Use this</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
