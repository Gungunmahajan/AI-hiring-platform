"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveQuestionSettings } from "../../actions";
import { Info } from "../../Info";

const field = "w-full rounded-lg border border-ink/15 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-100";
const lab = "text-[11px] font-semibold uppercase tracking-wide text-ink/55";

export function SettingsForm({ id, minScore, seconds, weight, level }: { id: string; minScore: number; seconds: number; weight: number; level: "easy" | "medium" | "hard" }) {
  const [min, setMin] = useState(minScore);
  const [sec, setSec] = useState(seconds);
  const [w, setW] = useState(weight);
  const [lvl, setLvl] = useState(level);
  const [all, setAll] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function save() {
    setMsg(null);
    start(async () => {
      const r = await saveQuestionSettings(id, { minScore: min, seconds: sec, weight: w, level: lvl, applyAll: all });
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      router.push(`/hr/positions/${id}/questions`); // saved: back to the questions page
    });
  }

  return (
    <div className="mt-6 space-y-6">
      <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 px-4 py-3 text-[13px] leading-relaxed text-ink/75">
        <p className="flex items-center gap-2 font-semibold text-ink"><span className="grid h-5 w-5 place-items-center rounded-full border border-amber-300 bg-white font-serif text-xs font-bold italic text-amber-700">i</span>What are these settings?</p>
        <p className="mt-1.5">Every interview question has a <b>minimum score</b>, a <b>time</b> and a <b>weight</b>, and the job has one <b>level</b> (easy, medium or hard). Set them once here and each new question starts with these values, so you do not have to fill them for every question. You can still change a single question on the Interview Questions page.</p>
      </div>

      <section className="rounded-2xl border border-brand-100 bg-white p-5 sm:p-7">
        <div className="grid gap-6 sm:grid-cols-2">
          <label className="block">
            <span className={lab}>Minimum score (0–10)<Info title="Minimum score">The lowest score (out of 10) an answer needs. The AI scores every answer from 0 to 10; below this number the answer counts as not good enough.</Info></span>
            <input type="number" min={0} max={10} step={0.5} value={min} onChange={(e) => setMin(Math.max(0, Math.min(10, Number(e.target.value) || 0)))} className={`${field} mt-1.5`} />
          </label>
          <label className="block">
            <span className={lab}>Time per question (min)<Info title="Time per question">How long the candidate gets to answer one question. The time of a round is the sum of its questions&apos; times.</Info></span>
            <input type="number" min={0.5} max={15} step={0.5} value={sec / 60} onChange={(e) => setSec(Math.round(Math.max(0.5, Math.min(15, Number(e.target.value) || 2)) * 60))} className={`${field} mt-1.5`} />
          </label>
          <label className="block">
            <span className={lab}>Weight (1–100)<Info title="Weight">How much a question counts in the total score. Weight 20 counts twice as much as weight 10. Keep all the same if every question matters equally.</Info></span>
            <input type="number" min={1} max={100} value={w} onChange={(e) => setW(Math.max(1, Math.min(100, Math.round(Number(e.target.value) || 1))))} className={`${field} mt-1.5`} />
          </label>
          <label className="block">
            <span className={lab}>Question level<Info title="Question level">How hard the interview should be: Easy, Medium or Hard. It is set once for the whole job and used by Round 1 and Round 2, so there is no level option on the Interview Flow page.</Info></span>
            <select value={lvl} onChange={(e) => setLvl(e.target.value as "easy" | "medium" | "hard")} className={`${field} mt-1.5`}>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </label>
        </div>

        <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-4">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
          <span className="text-sm"><b>Also apply to all existing questions</b><Info title="Apply to all">Tick this to overwrite the minimum score, time and weight of every question already written, in all rounds. Leave it off to change only new questions.</Info>
            <span className="block text-xs text-ink/55">Off: only new questions use these values.</span></span>
        </label>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="button" disabled={pending} onClick={save} className="btn-sheen rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-60">{pending ? "Saving…" : "Save settings"}</button>
          <Link href={`/hr/positions/${id}/questions`} className="rounded-xl border border-ink/15 px-5 py-3 text-sm font-semibold text-ink/75 transition hover:border-brand-300">← Back to questions</Link>
          {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>}
        </div>
      </section>
    </div>
  );
}
