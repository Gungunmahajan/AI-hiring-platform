"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import type { HrDefaults } from "@/lib/hrDefaults";
import { saveCompanyDefaults } from "../positions/actions";
import { INTERVIEW_LANGUAGES, SLOT_MINUTES, TIMEZONES } from "@/lib/hrConfig";
import { Choice, Duration, Field, Group } from "../positions/PositionForm";

const TABS = [["Interview settings", "Setup"], ["Resume screening", "Criteria"], ["Round 1", "Skill Showcase"], ["Round 2", "Discovery Call"]] as const;
const BOOK: [string, string][] = [["0", "Any time (no limit)"], ["1", "1 day"], ["2", "2 days"], ["3", "3 days"], ["5", "5 days"], ["7", "7 days"]];
const MODE: [string, string][] = [["video", "Video interview"], ["phone", "Telephonic (voice call)"], ["form", "Survey form (written answers)"]];

const last = TABS.length - 1;

/** The company's default criteria for the three stages. Saved once; every new job starts with them. */
export function DefaultsForm({ d }: { d: HrDefaults }) {
  const [tab, setTab] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [popup, setPopup] = useState(false);
  useEffect(() => {
    if (!popup) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setPopup(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [popup]);
  const show = (i: number) => ({ hidden: tab !== i, className: "mt-6 grid gap-x-5 gap-y-5 rounded-3xl border border-brand-100/80 bg-white p-6 shadow-[0_18px_40px_-18px_rgba(79,70,229,0.18)] sm:grid-cols-2 sm:p-8" });
  return (
    <form
      className="mt-6"
      onKeyDown={(e) => { if (e.key === "Enter" && tab < last && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); setTab(tab + 1); window.scrollTo({ top: 0, behavior: "smooth" }); } }}
      onSubmit={(e) => {
        e.preventDefault();
        if (tab < last) { setTab(tab + 1); window.scrollTo({ top: 0, behavior: "smooth" }); return; } // save only on the last step
        const fd = new FormData(e.currentTarget);
        setMsg(null);
        start(async () => {
          const r = await saveCompanyDefaults(fd);
          setMsg(r.ok ? { ok: true, text: "Saved. New jobs will start with these." } : { ok: false, text: r.error });
          if (r.ok) setPopup(true);
        });
      }}
    >
      <ol className="flex flex-wrap gap-2">
        {TABS.map(([name, tag], i) => (
          <li key={name}>
            <button type="button" onClick={() => setTab(i)} aria-current={i === tab} className={`rounded-xl px-5 py-2 text-left font-semibold transition ${i === tab ? "bg-brand-600 text-white shadow-md shadow-brand-600/30" : "bg-white text-ink/65 ring-1 ring-ink/10 hover:bg-brand-50"}`}>
              <span className={`block text-[10px] font-bold uppercase tracking-wide ${i === tab ? "text-white/75" : "text-ink/40"}`}>{tag}</span>{name}
            </button>
          </li>
        ))}
      </ol>

      <section {...show(1)}>
        <Group title="Who gets shortlisted" />
        <Field name="cutoff10" title="Cutoff score" info="Resumes at or above this score (out of 10) can book Round 1." type="number" step="0.5" min={0} max={10} def={d.screening.cutoff10} />
        <Field name="reviewFrom10" title="HR review from" info="From here up to the cutoff, HR decides by hand. Below it: not shortlisted." type="number" step="0.5" min={0} max={10} def={d.screening.reviewFrom10} />
        <Group title="What counts in the score (weights)" />
        <Field name="wSkills" title="Skills" type="number" min={0} max={100} def={d.screening.weights.skills} />
        <Field name="wExperience" title="Experience" type="number" min={0} max={100} def={d.screening.weights.experience} />
        <Field name="wProjects" title="Projects and JD keywords" type="number" min={0} max={100} def={d.screening.weights.projects} />
        <Field name="wEducation" title="Education" type="number" min={0} max={100} def={d.screening.weights.education} />
      </section>

      <section {...show(2)}>
        <Group title="How and when" />
        <Choice name="tMode" title="How is the interview held?" def={d.technical.mode} options={MODE} />
        <Duration name="tBook" title="Applicant must book within" def={String(d.technical.bookWithinDays)} zero="Any time (no limit)" maxDays={30} />
        <Group title="Passing and the next round" />
        <Field name="tPassMark" title="Minimum total score to go to Round 2 (/10)" info="Below this the applicant is rejected." type="number" step="0.5" min={0} max={10} def={d.technical.passMark} />
        <Choice name="tNextRound" title="After Round 1" def={d.technical.nextRound} options={[["auto", "Send the Round 2 invite automatically"], ["hr_approves", "HR approves each applicant first"]]} />
        <Duration name="tNext" title="Send the Round 2 invite" def={String(d.technical.nextDelayDays)} zero="Right away" maxDays={14} />
        <Choice name="reqMilestones" title="Invite needs every milestone passed" def={d.nextInterview.requireMilestones ? "on" : "off"} options={[["on", "Yes: otherwise HR decides"], ["off", "No: ignore milestone scores"]]} />
        <Choice name="reqMins" title="Invite needs every question's minimum" def={d.nextInterview.requireQuestionMins ? "on" : "off"} options={[["off", "No: only the total score counts"], ["on", "Yes: every answer must reach its minimum"]]} />
        <Group title="Question settings" />
        <Choice name="level" title="Level" info="How hard the questions are." def={d.defaultLevel} options={[["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]]} />
        <Field name="minScore" title="Min score (0–10)" info="The lowest score an answer needs to pass." type="number" step="0.5" min={0} max={10} def={d.defaultMinScore} />
        <Field name="minutes" title="Time per question (min)" info="Minutes for one question." type="number" step="0.5" min={0.5} max={15} def={Math.round((d.defaultSeconds / 60) * 10) / 10} />
        <Field name="weight" title="Weight (1–100)" info="Higher weight counts more in the total score." type="number" min={1} max={100} def={d.defaultWeight} />
      </section>

      <section {...show(3)}>
        <Group title="How and when" />
        <Choice name="hEnabled" title="Round 2" def={d.hr.enabled ? "on" : "off"} options={[["on", "On: run the Discovery Call"], ["off", "Off: skip Round 2"]]} />
        <Choice name="hMode" title="How is the interview held?" def={d.hr.mode} options={MODE} />
        <Duration name="hBook" title="Applicant must book within" def={String(d.hr.bookWithinDays)} zero="Any time (no limit)" maxDays={30} />
        <Duration name="hResult" title="Send the result mail after" def={String(d.hr.resultDelayDays)} zero="At once" maxDays={14} />
        <Group title="Passing" />
        <Field name="hPassMark" title="Pass mark (/10)" info="At or above it the applicant is Selected." type="number" step="0.5" min={0} max={10} def={d.hr.passMark} />
      </section>

      <section {...show(0)}>
        <Group title="Language and time" />
        <Choice name="interviewLanguage" title="Interview language" info="The language the AI asks and the candidate answers in." def={d.interviewLanguage} options={INTERVIEW_LANGUAGES.map((x) => [x, x])} />
        <Choice name="timezone" title="Time zone" info="The time zone new interview hours start in. Set your days and hours on the Availability page; candidates see slots in their own time zone." def={d.timezone} options={TIMEZONES} />
        <Choice name="slotMinutes" title="Interview duration" info="A fixed length for every interview booking. Auto uses the total time of your questions." def={String(d.slotMinutes)} options={SLOT_MINUTES.map((m) => [String(m), m === 0 ? "Auto (from the questions)" : `${m} minutes`])} />
      </section>

      <div className="sticky bottom-4 z-10 mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-ink/10 bg-white/95 p-4 shadow-[0_8px_30px_-8px_rgba(16,24,40,0.18)] backdrop-blur">
        <p className={`mr-auto text-sm ${msg ? (msg.ok ? "text-emerald-700" : "text-red-600") : "text-ink/50"}`}>{msg?.text ?? (tab < last ? `Step ${tab + 1} of ${TABS.length}. Nothing is saved until the last step.` : "Last step. Save to apply these to new jobs. Jobs you already made keep their own settings.")}</p>
        {tab > 0 && <button type="button" onClick={() => { setTab(tab - 1); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="rounded-xl border border-ink/15 px-5 py-3 text-sm font-semibold text-ink/70 transition hover:border-brand-300">← Back</button>}
        <button disabled={pending} className="btn-sheen rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-60">{pending ? "Saving…" : tab < last ? `Next: ${TABS[tab + 1][0]} →` : "Save defaults"}</button>
      </div>

      {popup && (
        <div role="dialog" aria-modal="true" aria-label="Defaults saved" onClick={() => setPopup(false)} className="fixed inset-0 z-[90] grid place-items-center bg-ink/40 p-4 backdrop-blur-sm [animation:fade-in_.15s_ease-out]">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-3xl bg-white p-7 text-center shadow-[0_30px_80px_-20px_rgba(40,30,90,0.5)] [animation:pop_.35s_cubic-bezier(.2,.9,.3,1.3)_both]">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-emerald-600">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="draw-check" aria-hidden><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
            </span>
            <h2 className="mt-4 text-lg font-bold">Default settings saved</h2>
            <p className="mt-1 text-sm text-ink/60">Resume screening, Round 1 and Round 2 criteria are set. Every new job will start with them.</p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button type="button" autoFocus onClick={() => setPopup(false)} className="rounded-xl border border-ink/15 px-5 py-2.5 text-sm font-semibold text-ink/75 hover:border-brand-300">Keep editing</button>
              <Link href="/hr/positions/new" className="btn-sheen rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600">Create a new job →</Link>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
