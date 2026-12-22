import type { Metadata } from "next";
import Link from "next/link";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Suspense } from "react";
import { getInterview } from "@/lib/interviewStore";
import { CATEGORY_LABEL } from "@/lib/interviewTypes";
import { canOpenInterview } from "@/lib/hrScopeData";
import { EVENT_LABEL, INTERVIEWER, type Interview } from "@/lib/interviewTypes";
import { Logo } from "@/components/Logo";
import { VoiceOnlyToggle } from "./VoiceOnlyToggle";
import { Replay, type ReplayItem } from "./Replay";

export const metadata: Metadata = { title: "Interview report — AI Recruit HR" };

const REC: Record<string, { label: string; cls: string }> = {
  strong_yes: { label: "Strong yes", cls: "bg-emerald-600 text-white" },
  yes: { label: "Yes", cls: "bg-emerald-100 text-emerald-800" },
  maybe: { label: "Maybe", cls: "bg-amber-100 text-amber-800" },
  no: { label: "No", cls: "bg-red-100 text-red-800" },
};
const SEV: Record<string, string> = { info: "bg-ink/5 text-ink/60", warning: "bg-amber-100 text-amber-800", critical: "bg-red-100 text-red-800" };

export default function InterviewReportPage({ params }: PageProps<"/hr/interviews/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-paper" />}>
      <Report params={params} />
    </Suspense>
  );
}

async function Report({ params }: { params: PageProps<"/hr/interviews/[id]">["params"] }) {
  const { id } = await params;
  const found = await getInterview(id);
  const iv = found && (await canOpenInterview(found)) ? found : undefined;
  if (!iv)
    return (
      <div className="grid min-h-screen place-items-center bg-paper px-5">
        <div className="card max-w-md p-8 text-center">
          <h1 className="font-display text-2xl font-bold">No report yet</h1>
          <p className="mt-2 text-sm text-ink/60">This interview has not started, so there is nothing to show. The report appears here once the candidate has taken the interview.</p>
          <Link href="/hr/applicants" className="mt-5 inline-block text-sm font-semibold text-brand-600 hover:underline">← Back to applicants</Link>
        </div>
      </div>
    );
  const r = iv.report;
  const recBytes = await stat(path.join(process.cwd(), "data", "recordings", `${id}.webm`)).then((s) => s.size).catch(() => 0);

  return (
    <div className="min-h-screen bg-paper">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <Link href="/hr/interviews" className="text-sm font-semibold text-brand-600 hover:underline">← All interviews</Link>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-5 pb-16">
        <div className="card p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-bold">{iv.candidateName}</h1>
              <p className="text-sm text-ink/55">{iv.candidateEmail} · {iv.jobTitle} · {new Date(iv.scheduledAt).toLocaleString("en-IN")}</p>
              <p className="mt-1 text-xs text-ink/45">
                Status: <b>{iv.status}</b>{iv.endReason ? ` — ${iv.endReason}` : ""} · Engine: {iv.engine === "claude" ? "Claude" : "local rules"}
                {iv.mode ? ` · Mode: ${iv.mode === "voice" ? "voice only" : "video"}` : ""}{iv.reconnects ? ` · Reconnects: ${iv.reconnects}` : ""}
              </p>
              {iv.candidateFeedback && (
                <p className="mt-1.5 text-xs text-ink/60">
                  Candidate feedback: <b>{["Poor", "Nah!", "Okay", "Nice", "Loved it!"][iv.candidateFeedback.rating - 1]}</b> ({iv.candidateFeedback.rating}/5){iv.candidateFeedback.comment ? ` · “${iv.candidateFeedback.comment}”` : ""}
                </p>
              )}
            </div>
            {iv.status === "in_progress" && (
              <Link href={`/hr/interviews/${iv.id}/live`} className="rounded-full bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500">● Watch live</Link>
            )}
            {r && <span className={`rounded-full px-4 py-2 text-sm font-bold ${REC[r.recommendation].cls}`}>AI recommendation: {REC[r.recommendation].label}</span>}
          </div>
          {iv.status === "scheduled" && <VoiceOnlyToggle id={iv.id} initial={Boolean(iv.voiceOnlyApproved)} />}
          {r ? (
            <>
              <div className="mt-6 grid gap-4 sm:grid-cols-3">
                <Stat label="Overall score" value={`${r.overall}%`} />
                <Stat label="Integrity score" value={`${r.integrity}%`} tone={r.integrity < 60 ? "bad" : r.integrity < 85 ? "mid" : "good"} />
                <Stat label="Proctoring warnings" value={`${iv.warnings}`} tone={iv.warnings ? "mid" : "good"} />
              </div>
              <p className="mt-6 text-sm leading-relaxed text-ink/75">{r.summary}</p>
              <div className="mt-6 grid gap-6 md:grid-cols-3">
                <div>
                  <h3 className="text-sm font-semibold">Skill scores</h3>
                  <ul className="mt-2 space-y-2">
                    {r.skillScores.map((s) => (
                      <li key={s.skill} className="text-sm">
                        <div className="flex justify-between"><span>{s.skill}</span><span className="font-semibold">{s.score}%</span></div>
                        <div className="mt-1 h-1.5 rounded-full bg-ink/10"><div className="h-full rounded-full bg-brand-500" style={{ width: `${s.score}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                </div>
                {r.rules && (
                  <div className="sm:col-span-2">
                    <h3 className="text-sm font-bold">Scoring rules</h3>
                    <p className="mt-1 text-sm text-ink/70">Weighted total <b>{r.rules.weighted10}/10</b>{r.rules.belowMin.length ? ` · ${r.rules.belowMin.length} answer(s) below the minimum` : " · every answer reached its minimum"}</p>
                    <ul className="mt-2 space-y-1">
                      {r.rules.milestones.map((m) => (
                        <li key={m.id} className="text-sm">
                          <span className={`mr-2 rounded-full px-2 py-0.5 text-xs font-bold ${m.passed ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>Milestone {m.passed ? "passed" : m.onFail === "reject" ? "failed · rejected" : "failed · HR to decide"}</span>
                          {m.text} <span className="text-ink/50">({m.score}/10, minimum {m.min})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <List title="Strengths" items={r.strengths} />
                <List title="Gaps" items={r.gaps} />
              </div>
                {r.categoryScores && r.categoryScores.length > 0 && (
                  <div className="mt-6">
                    <h3 className="text-sm font-semibold">Interview coverage</h3>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {r.categoryScores.map((c) => (
                        <div key={c.category} className="rounded-xl border border-ink/10 px-3 py-2 text-sm">
                          <div className="flex justify-between"><span>{c.label}</span><span className="font-semibold">{c.score}%</span></div>
                          <div className="mt-1 h-1.5 rounded-full bg-ink/10"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${c.score}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </>
          ) : (
            <p className="mt-4 text-sm text-ink/55">The report appears here when the interview ends.</p>
          )}
        </div>

        {recBytes > 0 && (
          <Replay
            src={`/api/admin/interviews/${id}/recording`}
            downloadHref={`/api/admin/interviews/${id}/recording?download=1`}
            sizeMb={(recBytes / 1048576).toFixed(1)}
            interviewer={INTERVIEWER.name}
            items={replayItems(iv)}
          />
        )}

        <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <div className="card p-6">
            <h2 className="font-display text-xl font-bold">Transcript & per-answer evaluation</h2>
            <ol className="mt-4 space-y-5">
              {iv.questions.map((q) => {
                const a = iv.answers.find((x) => x.questionId === q.id);
                const dr = !a && iv.draft?.questionId === q.id && iv.draft.text ? iv.draft : undefined; // being answered when the interview stopped
                const marks = a?.eval ? a.eval.score : a || dr ? null : 0; // not answered = 0, answered but not scored yet = no mark
                const tone = marks === null ? "bg-ink/5 text-ink/50" : marks >= 7 ? "bg-emerald-50 text-emerald-700" : marks >= 5 ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700";
                return (
                  <li key={q.id} className="border-b border-line pb-5 last:border-0">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Q{iv.questions.indexOf(q) + 1} · {q.category ? `${CATEGORY_LABEL[q.category]} · ` : ""}{q.kind.replace("_", "-")} · {q.skill}</p>
                        <p className="mt-1 font-semibold">{q.text}</p>
                      </div>
                      <div className={`shrink-0 rounded-xl px-3 py-1.5 text-center ${tone}`}>
                        <div className="text-xl font-extrabold leading-none">{marks === null ? "–" : marks}<span className="text-xs font-bold opacity-60">/10</span></div>
                        <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide opacity-70">{marks === null ? "not scored" : "marks"}</div>
                      </div>
                    </div>
                    {a ? (
                      <>
                        {a.partial && <p className="mt-2 text-xs font-semibold text-amber-700">Partial answer: the interview ended before it was submitted. Marked on what was said.</p>}
                        <p className="mt-2 whitespace-pre-wrap rounded-xl bg-paper p-3 text-sm text-ink/80">{a.text || <i className="text-ink/40">No answer</i>}</p>
                        <p className="mt-2 text-xs text-ink/50">
                          {a.durationSec}s · typed/spoken {a.typedChars} chars · inserted {a.pastedChars} chars
                        </p>
                        {a.eval && (
                          <div className="mt-2 text-sm">
                            {q.milestone && <span className="mr-1.5 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">Milestone</span>}<span className="text-ink/50">relevance {a.eval.relevance} · depth {a.eval.depth} · communication {a.eval.communication}</span>
                            {a.eval.summary && <p className="mt-1 text-ink/80"><b>Said:</b> {a.eval.summary}</p>}
                            <p className="text-ink/70">{a.eval.feedback}</p>
                            {(a.eval.strengths?.length || a.eval.gaps?.length) ? (
                              <div className="mt-1.5 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
                                {a.eval.strengths?.length ? <ul className="space-y-0.5 text-emerald-700">{a.eval.strengths.map((x) => <li key={x}>✓ {x}</li>)}</ul> : <span />}
                                {a.eval.gaps?.length ? <ul className="space-y-0.5 text-amber-700">{a.eval.gaps.map((x) => <li key={x}>△ {x}</li>)}</ul> : null}
                              </div>
                            ) : null}
                            {a.eval.flags.map((f) => <span key={f} className="mr-1 mt-1 inline-block rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">⚑ {f}</span>)}
                          </div>
                        )}
                      </>
                    ) : dr ? (
                      <>
                        <p className="mt-2 text-xs font-semibold text-amber-700">Partial answer: the latest part saved while the candidate was answering. Not marked yet.</p>
                        <p className="mt-2 whitespace-pre-wrap rounded-xl bg-paper p-3 text-sm text-ink/80">{dr.text}</p>
                      </>
                    ) : (
                      <p className="mt-2 text-sm text-ink/40">Not answered</p>
                    )}
                  </li>
                );
              })}
              {iv.questions.length === 0 && <p className="text-sm text-ink/45">Questions are generated from the JD when the candidate starts.</p>}
            </ol>
          </div>

          <div className="space-y-6">
            <div className="card p-6">
              <h2 className="font-display text-xl font-bold">Proctoring report</h2>
              {(() => {
                const n = (...t: string[]) => iv.events.filter((e) => t.includes(e.type) && e.severity !== "info").length;
                const away = iv.events.reduce((a, e) => a + (["tab_hidden", "window_blur"].includes(e.type) ? (e.durationSec ?? 0) : 0), 0);
                const rows: [string, string][] = [
                  ["Round", iv.round === "hr" ? "Discovery Call" : "Skill Showcase"],
                  ["Total violations", `${iv.warnings}${iv.proctorPolicy ? ` (limit ${iv.proctorPolicy.maxWarnings})` : ""}`],
                  ["Tab switches", `${n("tab_hidden")}`],
                  ["Window focus lost", `${n("window_blur")}${away ? ` · ${away}s away in total` : ""}`],
                  ["Camera interruptions", `${n("camera_off", "virtual_camera")}`],
                  ["Face events (not visible / more than one)", `${n("no_face")}`],
                  ["Looking away", `${n("looking_away")}`],
                  ["Other voice heard", `${n("other_voice")}`],
                  ["Screen sharing stopped", `${n("screen_share_stopped")}`],
                  ["Interview status", iv.status === "terminated" ? "Ended by proctoring policy" : iv.status],
                ];
                return (
                  <>
                    {iv.flagged && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-800 ring-1 ring-amber-200">Flagged for review: {iv.flagReason}</p>}
                    <dl className="mt-3 divide-y divide-ink/5 text-sm">
                      {rows.map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-3 py-1.5">
                          <dt className="text-ink/55">{k}</dt>
                          <dd className="font-semibold">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-3 text-xs text-ink/45">This report is a guide. Face and gaze detection can be wrong, so please review the timeline and decide yourself.</p>
                  </>
                );
              })()}
              <h3 className="mt-5 text-sm font-semibold">Event timeline</h3>
              <ul className="mt-2 space-y-2">
                {iv.events.length === 0 && <li className="text-sm text-ink/45">No events.</li>}
                {iv.events.map((e, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${SEV[e.severity]}`}>{e.severity}</span>
                    <div>
                      <p>{EVENT_LABEL[e.type]}</p>
                      <p className="text-xs text-ink/45">{new Date(e.at).toLocaleTimeString("en-IN")}{e.durationSec !== undefined ? ` · ${e.durationSec}s` : ""}{e.warningNo ? ` · warning ${e.warningNo}` : ""}{e.detail ? ` · ${e.detail}` : ""}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            {iv.systemCheck && (
              <div className="card p-6">
                <h2 className="font-display text-xl font-bold">System check at start</h2>
                <ul className="mt-3 space-y-1 text-sm">
                  {Object.entries(iv.systemCheck).map(([k, v]) => (
                    <li key={k}>{v.ok ? "✅" : "❌"} {k} <span className="text-ink/45">{v.detail}</span></li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "mid" | "bad" }) {
  const c = tone === "bad" ? "text-red-600" : tone === "mid" ? "text-amber-600" : tone === "good" ? "text-emerald-600" : "text-ink";
  return (
    <div className="rounded-2xl bg-paper p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink/45">{label}</p>
      <p className={`mt-1 font-display text-3xl font-bold ${c}`}>{value}</p>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-2 space-y-1.5 text-sm text-ink/70">
        {items.length ? items.map((s) => <li key={s}>• {s}</li>) : <li className="text-ink/40">—</li>}
      </ul>
    </div>
  );
}


/** The conversation in time order, with each line's moment in the recording (seconds from when the interview started). */
function replayItems(iv: Interview): ReplayItem[] {
  const start = iv.startedAt ? Date.parse(iv.startedAt) : NaN;
  if (!Number.isFinite(start)) return [];
  const at = (iso: string) => Math.max(0, (Date.parse(iso) - start) / 1000);
  const out: ReplayItem[] = [];
  let lastEnd = 0;
  iv.questions.forEach((q, i) => {
    const a = iv.answers.find((x) => x.questionId === q.id);
    out.push({ t: i === 0 ? 0 : lastEnd, who: "ai", text: q.text, tag: q.skill });
    if (a) {
      out.push({ t: at(a.startedAt), who: "candidate", text: a.text, score: a.eval?.score });
      lastEnd = at(a.submittedAt);
    }
  });
  return out.sort((x, y) => x.t - y.t);
}
