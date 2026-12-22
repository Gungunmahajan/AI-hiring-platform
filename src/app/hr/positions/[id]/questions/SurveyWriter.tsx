"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import type { QBlock } from "@/lib/hrConfig";
import { suggestBriefFor, suggestSurveyFor } from "../../actions";

const field = "w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-100";

/** Survey form round: the AI writes objective questions (4 options, right answer marked) and written questions (with the possible answer). HR edits them below. */
export function SurveyWriter({ id, roundName, round = "single", level = "medium", have, onWrite, settingsHref }: { id: string; roundName: string; round?: "technical" | "hr" | "single"; level?: "easy" | "medium" | "hard"; have: boolean; onWrite: (blocks: QBlock[]) => void; settingsHref?: string }) {
  const [obj, setObj] = useState(8);
  const [wr, setWr] = useState(4);
  const [brief, setBrief] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const [bBusy, setBBusy] = useState(false);
  const tried = useRef(false);
  const writeBrief = () => {
    setBBusy(true);
    suggestBriefFor(id, round === "hr" ? "hr" : "technical").then((r) => { if (r.ok && r.brief) setBrief(r.brief.slice(0, 800)); }).catch(() => {}).finally(() => setBBusy(false));
  };
  useEffect(() => { // the AI writes what to test from the JD, so HR does not start from a blank box
    if (tried.current) return;
    tried.current = true;
    writeBrief();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const total = obj + wr;
  const clamp = (v: string) => Math.max(0, Math.min(15, Math.round(Number(v) || 0)));
  function go() {
    setMsg("");
    if (total < 1) return setMsg("Choose at least one question.");
    if (total > 15) return setMsg("A survey form can have up to 15 questions.");
    start(async () => {
      const r = await suggestSurveyFor(id, obj, wr, `${roundName ? `This is the "${roundName}" round. ` : ""}${brief}`.trim(), level, round);
      if (!r.ok) return setMsg(r.error);
      if (!r.blocks.length) return setMsg("The AI wrote no questions. Try describing the round a little more.");
      onWrite(r.blocks);
    });
  }
  return (
    <div className="rounded-2xl border border-brand-100 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-ink/60">Write the survey form with AI</h3>
        <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">Interview type: Survey form{settingsHref ? <> · <a href={settingsHref} className="underline">change in round settings</a></> : null}</span>
      </div>
      <p className="mt-1 text-sm text-ink/55">Every part of the round gets both objective and written questions, mixed, at the level set in Question settings (<b className="capitalize">{level}</b>). Objective questions have 4 options with the right answer marked. Written questions come with a possible answer for the AI to mark against. You can edit everything below.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="text-[11px] font-semibold uppercase tracking-wide text-ink/45">Objective questions</span>
          <input inputMode="numeric" value={obj} onChange={(e) => setObj(clamp(e.target.value))} className={`${field} mt-1`} /></label>
        <label className="block"><span className="text-[11px] font-semibold uppercase tracking-wide text-ink/45">Written questions</span>
          <input inputMode="numeric" value={wr} onChange={(e) => setWr(clamp(e.target.value))} className={`${field} mt-1`} /></label>
      </div>
      <p className={`mt-1.5 text-xs ${total >= 10 && total <= 15 ? "text-emerald-700" : "text-amber-700"}`}>{total} questions in total. 10 to 15 works best.</p>
      <label className="mt-3 block"><span className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink/45">What to test (the AI wrote this from your JD, edit if you like)<button type="button" disabled={bBusy} onClick={(e) => { e.preventDefault(); writeBrief(); }} className="rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-brand-700 hover:bg-brand-100 disabled:opacity-60">{bBusy ? "Writing…" : "Write again"}</button></span>
        <textarea value={brief} onChange={(e) => setBrief(e.target.value.slice(0, 800))} rows={2} placeholder={bBusy ? "Writing from your JD…" : "For example: customer handling, target setting, CRM basics"} className={`${field} mt-1 resize-none`} /></label>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={go} className="btn-sheen inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60">{busy ? "Writing the form…" : have ? "Write them again" : "Generate the survey form"}</button>
        {busy && <span className="text-sm text-ink/55">Writing questions, options and answers from your JD. This takes a few seconds.</span>}
        {msg && <span className="text-sm text-red-600">{msg}</span>}
      </div>
    </div>
  );
}
