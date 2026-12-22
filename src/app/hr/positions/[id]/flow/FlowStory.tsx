"use client";
// The interview process, simply: HR setup, then the resume, then each round, and one report at the end.
// A "No" at any step leaves upward to a rejection mail. Click a step to see its settings and open them in place.
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";

export type StoryData = {
  title: string;
  cutoff: number; reviewFrom: number;
  weights: { skills: number; experience: number; projects: number; education: number };
  language: string;
  r1: { name: string; minutes: number; questions: number; pass: number; mode: string; book: number; next: "auto" | "hr_approves"; nextDelay: number };
  r2: { on: boolean; name: string; minutes: number; questions: number; pass: number; mode: string; book: number; result: number };
  extra: { name: string; minutes: number; questions: number; pass: number; mode: string; inviteDays: number }[]; // rounds HR added after Round 2 (Round 3 ...)
  preview?: boolean; settingsHref: string; nextHref: string; dashboardHref: string; baseHref: string;
};

type Sub = { label: string; value: string; icon: string; href?: string; mail?: boolean; only?: string; steps?: Step[] };
type Step = { label: string; href: string; only?: string; round?: string };
type Pop = { href: string; title: string; only?: string; steps?: Step[]; i?: number };
type Node = { bands?: { rev: number; cut: number }; mini?: { q: number; pass: number; to: string; resume?: boolean }; key: string; x: number; y: number; icon: string; label: string; sub: string; up?: boolean; subs: Sub[]; num?: number; circle?: "bad" | "hr" | "mail"; crit?: Crit; when?: string };
type Crit = { title: string; chips?: { l: string; v: number }[]; rows?: string[]; rules?: { k: "pass" | "review" | "fail"; n: string; to: string }[] };
type Edge = { from: string; to: string; label?: string; no?: boolean; hr?: boolean; rv?: "approve" | "reject"; mail?: string; tip?: string };

const dur = (d: number, zero: string) => (!d ? zero : d < 1 ? `${Math.round(d * 24)} hour${Math.round(d * 24) === 1 ? "" : "s"}` : `${d} day${d === 1 ? "" : "s"}`);
const typeIcon = (m: string) => (m === "phone" ? I.phone : m === "form" ? I.doc : I.video);
const how = (m: string) => (m === "phone" ? "phone call" : m === "form" ? "written form" : "video interview");

const I = {
  setup: "M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z",
  user: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  doc: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6",
  cal: "M7 3v3M17 3v3M4 8h16M5 5h14v16H5z",
  video: "M4 6h12v12H4zM16 10l5-3v10l-5-3",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01",
  check: "M5 13l4 4L19 7",
  mail: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 6.5l9 6.5 9-6.5",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  x: "M18 6L6 18M6 6l12 12",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  up: "M12 16V4M7 9l5-5 5 5M4 20h16",
  filter: "M4 5h16l-6.5 8v6l-3-1.5V13z",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2l-1-2-3 1 .5 2L6 8.5 4 8l-1 3 2 1v1l-2 1 1 3 2-.5L7.5 18l-.5 2 3 1 1-2h2l1 2 3-1-.5-2 1.5-1.5 2 .5 1-3-2-1z",
};

const BOT = "M12 8V4H8M4 8h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM2 14h2M20 14h2M15 13v2M9 13v2";
function GmailIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <path fill="#4caf50" d="M45 16.2l-5 2.75-5 4.75L35 40h7c1.657 0 3-1.343 3-3V16.2z" />
      <path fill="#1e88e5" d="M3 16.2l3.614 1.71L13 23.7V40H6c-1.657 0-3-1.343-3-3V16.2z" />
      <polygon fill="#e53935" points="35,11.2 24,19.45 13,11.2 12,17 13,23.7 24,31.95 35,23.7 36,17" />
      <path fill="#c62828" d="M3 12.298V16.2l10 7.5V11.2L9.876 8.859C9.132 8.301 8.228 8 7.298 8 4.924 8 3 9.924 3 12.298z" />
      <path fill="#fbc02d" d="M45 12.298V16.2l-10 7.5V11.2l3.124-2.341C38.868 8.301 39.772 8 40.702 8 43.076 8 45 9.924 45 12.298z" />
    </svg>
  );
}

const TILE = true; // n8n style: small tiles on one line, a branch curves away at every IF
const SHOW_DETAIL = false; // the small score flows above/below the line; off keeps the canvas simple
const STEP = 250, GM = 215, X0 = 120, MAINY = 330, UPY = 90, HALF = 44, CH = 620, W = 176, G = 22;

const byLabel = (ns: Node[], key: string) => ns.find((n) => n.key === key)?.label ?? key;

const MC = (k: string) => k.startsWith("sch") ? { bg: "#ecfeff", fg: "#0891b2", bd: "#a5f3fc" } : k.startsWith("conf") ? { bg: "#eff6ff", fg: "#2563eb", bd: "#bfdbfe" } : k === "live" ? { bg: "#ecfdf5", fg: "#059669", bd: "#a7f3d0" } : k === "inv1" ? { bg: "#eff6ff", fg: "#2563eb", bd: "#bfdbfe" } : k === "inv2" ? { bg: "#f5f3ff", fg: "#7c3aed", bd: "#ddd6fe" } : { bg: "#fff7ed", fg: "#ea580c", bd: "#fed7aa" };

function build(d: StoryData) {
  const set = d.settingsHref, q = `${d.baseHref}/questions`;
  const r1 = d.r1, r2 = d.r2;
  const rounds = [
    { key: "r1", label: "Round 1", sub: `AI interview · ${how(r1.mode)} · ${r1.minutes} min`, anchor: "#s-R1", info: r1, ask: "R1" },
    ...(r2.on ? [{ key: "r2", label: "Round 2", sub: `AI interview · ${how(r2.mode)} · ${r2.minutes} min`, anchor: "#s-R2", info: r2, ask: "R2" }] : []),
    ...d.extra.map((e, i) => ({ key: `x${i}`, label: `Round ${3 + i}`, sub: `AI interview · ${how(e.mode)} · ${e.minutes} min`, anchor: "", info: { minutes: e.minutes, questions: e.questions, pass: e.pass, mode: e.mode } as { minutes: number; questions: number; pass: number; mode: string }, ask: `X${i}` })),
  ];
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  let x = X0;
  nodes.push({ key: "jd", x, y: MAINY, icon: I.setup, label: "JD", sub: "HR setup", crit: { title: "HR sets up", rows: ["Role, skills, salary, place", "AI drafts the JD, HR edits it"] }, when: "Day 0 · HR publishes", subs: [
    { label: "JD", value: "", icon: I.setup, href: `${d.baseHref}/builder`, steps: d.preview ? [{ label: "Create the job and JD", href: "/hr/positions/new" }] : [{ label: "Job and JD form", href: `${d.baseHref}/builder` }, { label: "Review the JD", href: d.baseHref }, { label: "System settings", href: `${set}#s-Slot`, only: "Slot" }] },
  ] });
  x += GM;
  nodes.push({ key: "live", x, y: MAINY, circle: "mail", icon: I.globe, label: "Job goes live", sub: "Candidates can apply", subs: [] });
  x += GM;
  nodes.push({ key: "apply", x, y: MAINY, icon: I.user, label: "Candidate applies", sub: "Fills the form, uploads a resume", crit: { title: "Candidate gives", rows: ["Name, email, phone", "Resume upload"] }, when: "Any time after the JD is live", subs: [
    { label: "Candidate applies", value: "", icon: I.doc, href: `/apply?role=${d.baseHref.split("/").pop()}` },
  ] });
  edges.push({ from: "jd", to: "live" });
  edges.push({ from: "live", to: "apply" });
  x += STEP;
  nodes.push({ key: "upload", x, y: MAINY, icon: I.up, label: "Uploads resume", sub: "PDF or Word file", subs: [{ label: "Candidate applies", value: "", icon: I.doc, href: `/apply?role=${d.baseHref.split("/").pop()}` }] });
  x += STEP;
  nodes.push({ key: "screen", x, y: MAINY, icon: I.doc, label: "Resume screening", sub: "AI scores it out of 10", crit: { title: "Resume score out of 10", chips: [{ l: "Skills", v: d.weights.skills }, { l: "Experience", v: d.weights.experience }, { l: "Projects", v: d.weights.projects }, { l: "Education", v: d.weights.education }] }, when: "Instant, right after applying", subs: [
    { label: "Resume screening", value: "", icon: I.doc, href: `${set}#s-CV`, only: "apply", steps: [{ label: "Resume screening and Round 1 invitation", href: `${set}#s-CV`, only: "apply" }] },
  ] });
  nodes[nodes.length - 1].bands = { rev: d.reviewFrom, cut: d.cutoff };
  edges.push({ from: "apply", to: "upload" });
  edges.push({ from: "upload", to: "screen" });
  const fails: { key: string; label: string }[] = [{ key: "screen", label: `0 to ${d.reviewFrom}` }];
  let prev = "screen";
  rounds.forEach((r, i) => {
    const next = rounds[i + 1];
    x += GM;
        const inviteSub = i === 0 ? "Mail sent right away" : i === 1 ? `${r1.next === "hr_approves" ? "Mail sent after HR approves" : r1.nextDelay ? `Mail sent after ${dur(r1.nextDelay, "")}` : "Mail sent right away"}` : (() => { const dd = d.extra[i - 2]?.inviteDays ?? 0; return dd ? `Mail sent after ${dd} day${dd > 1 ? "s" : ""}` : "Mail sent right away"; })();
    const mailSubs: Sub[] = i === 0 ? [{ label: "Round 1 invite", value: "", icon: I.mail, href: `${set}#s-CV`, only: "apply", steps: [{ label: "Resume screening and Round 1 invitation", href: `${set}#s-CV`, only: "apply" }] }] : i === 1 ? [{ label: "Round 2 invite", value: "", icon: I.mail, href: `${set}#s-R1`, only: "R1", steps: [{ label: "Round 1 settings", href: `${set}#s-R1`, only: "R1" }] }] : [];
    nodes.push({ key: `inv${i + 1}`, x, y: MAINY, circle: "mail", icon: I.mail, label: `${r.label} invite`, sub: inviteSub, subs: mailSubs });
    edges.push({ from: prev, to: `inv${i + 1}`, label: i === 0 ? `${d.cutoff} to 10` : `${rounds[i - 1].info.pass} to 10` });
    x += GM;
    const subs: Sub[] = [
      { label: `${r.label} settings and questions`, value: `${how(r.info.mode)} · ${r.info.minutes} min · ${r.info.questions} questions · pass ${r.info.pass}/10`, icon: I.gear, href: r.anchor ? `${set}${r.anchor}` : set, steps: r.key.startsWith("x") ? [{ label: `${r.label} questions and settings`, href: q, round: r.label.replace(/\D/g, "") }] : [{ label: `${r.label} questions`, href: q, round: r.label.replace(/\D/g, "") }, { label: `${r.label} settings`, href: r.anchor ? `${set}${r.anchor}` : set, only: r.anchor ? r.anchor.slice(3) : undefined }] },
    ];
    nodes.push({ key: `sch${i + 1}`, x, y: MAINY, circle: "mail", icon: I.cal, label: "Schedule interview", sub: "Candidate picks a date and time", subs: [{ label: "Schedule interview", value: "", icon: I.cal, href: `/interview/book?jobId=${d.baseHref.split("/").pop()}` }] }); // the page the candidate sees when booking
    x += GM;
    nodes.push({ key: `conf${i + 1}`, x, y: MAINY, circle: "mail", icon: I.mail, label: "Confirmation mail", sub: "Slot and interview link sent", subs: [] });
    x += GM;
    nodes.push({ key: r.key, mini: { q: r.info.questions, pass: r.info.pass, to: next ? (rounds[i + 1] ? `inv${i + 2}` : "report") : "report" }, x, y: MAINY, icon: typeIcon(r.info.mode), label: r.label, sub: r.sub, subs, crit: { title: `${how(r.info.mode)} · ${r.info.minutes} min · ${r.info.questions} questions`, rows: ["AI marks every answer out of 10", `Score = average of the answers`, `Pass at ${r.info.pass} or more`] }, when: i === 0 ? `Invite → book within ${r1.book} day${r1.book === 1 ? "" : "s"}` : i === 1 ? `${r1.next === "hr_approves" ? "After HR approves" : r1.nextDelay ? `Invite after ${dur(r1.nextDelay, "")}` : "Invite right away"} · book within ${r2.book} days` : (() => { const dd = d.extra[i - 2]?.inviteDays ?? 0; return dd ? `Invite after ${dd} day${dd > 1 ? "s" : ""}` : "Invite right away"; })() });
    edges.push({ from: `inv${i + 1}`, to: `sch${i + 1}`, label: "Books slot" });
    edges.push({ from: `sch${i + 1}`, to: `conf${i + 1}`, label: "Confirmed" });
    edges.push({ from: `conf${i + 1}`, to: r.key, label: "At slot time" });
    fails.push({ key: r.key, label: `0 to ${r.info.pass}` });
    prev = r.key;
  });
  x += STEP;
  const last = rounds[rounds.length - 1];
  nodes.push({ key: "report", x, y: MAINY, icon: I.chart, label: "HR report", sub: "Scores, recording", crit: { title: "HR sees every score, recording and report", rows: ["Then picks who to select"] }, when: d.r2.on && d.r2.result ? `Result ~${d.r2.result} day${d.r2.result === 1 ? "" : "s"} after the last round` : "Right after the last round", subs: [
    { label: "HR report", value: "", icon: I.chart, href: d.dashboardHref },
  ] });
  edges.push({ from: prev, to: "report", label: `${last.info.pass} to 10` });
  x += GM;
  nodes.push({ key: "sel", x, y: MAINY, icon: I.mail, label: "", sub: "", subs: [] });
  edges.push({ from: "report", to: "sel", label: "Selected" });
  let cnt = 0;
  nodes.forEach((n) => { n.y = MAINY; if (n.key !== "sel" && n.circle !== "mail") n.num = ++cnt; });
  fails.forEach((f) => {
    const st = nodes.find((n) => n.key === f.key)!;
    const split = f.key === "screen"; // the resume score has two ways out: HR review and rejection
    nodes.push({ key: `rej-${f.key}`, x: st.x - (split ? 105 : 0), y: st.y + 225, up: true, circle: "bad", icon: I.mail, label: "Rejection mail", sub: split ? `${f.label.replace("0 to ", "Under ")} or HR rejects` : `Score ${f.label}`, subs: [] });
    edges.push({ from: f.key, to: `rej-${f.key}`, label: f.label, no: true });
    if (split) {
      nodes.push({ key: "rev", x: st.x + 40, y: st.y - 235, up: true, circle: "hr", icon: I.eye, label: "HR review", sub: "You decide", subs: [] });
      edges.push({ from: "screen", to: "rev", label: `${d.reviewFrom} to ${d.cutoff}`, no: true, hr: true });
      edges.push({ from: "rev", to: "inv1", label: "HR approves", rv: "approve" }); // HR review has two ways out
      edges.push({ from: "rev", to: "rej-screen", label: "HR rejects", no: true, rv: "reject" });
    }
  });
  const w = d.weights;
  edges.forEach((e) => {
    if (e.to.startsWith("sch")) { e.tip = "The candidate opens the invite mail and picks a free date and time on the interview calendar."; return; }
    if (e.from.startsWith("sch")) { e.tip = "The slot is booked, so a confirmation mail with the interview link goes to the candidate."; return; }
    if (e.from.startsWith("conf")) { e.tip = "At the booked time the candidate joins and the AI takes the interview."; return; }
    if (e.rv) { e.tip = e.rv === "approve" ? "HR reads the resume and approves it: the candidate gets the Round 1 invite." : "HR reads the resume and rejects it: the candidate gets the rejection mail."; return; }
    if (e.hr) { e.tip = `Resume score between ${d.reviewFrom} and ${d.cutoff}: HR looks at the resume and decides to send it to Round 1 or reject.`; return; }
    if (e.no) { e.tip = e.from === "screen" ? `Resume score is below ${d.reviewFrom} out of 10, so the candidate gets the rejection mail.` : `The round score is below the passing score, so the candidate gets the rejection mail.`; return; }
    if (e.from === "screen") e.tip = `Resume score (out of 10) = Skills ${w.skills}% + Experience ${w.experience}% + Projects ${w.projects}% + Education ${w.education}%. ${d.cutoff}+ goes to Round 1. Below ${d.reviewFrom} is rejected. In between waits for HR to decide.`;
    else if (e.to === "report" || e.to.startsWith("inv") || e.to.startsWith("r") || e.to.startsWith("x")) e.tip = "Round score (out of 10) = the AI marks every answer out of 10, then takes the average using each question's weight. Passing score or more moves to the next step.";
  });
  return { nodes, edges };
}

export function FlowStory({ data }: { data: StoryData }) {
  const { nodes: base } = build(data); // the popup data of every step comes from here
  type E2 = { from: string; to: string; label?: string; sub?: string; k: "m" | "t" | "f" | "h" | "a" | "r" | "s" | "c"; tip?: string };
  const wt = data.weights;
  const mkIf = (key: string, pass: number): Node => ({ key, x: 0, y: 0, icon: I.filter, label: "IF", sub: `Score ≥ ${pass}`, subs: [] });
  const spine: Node[] = [];
  const invWhen: Record<string, string> = {}; // "after 1 day", "right away" ... from the settings, shown on the line into each invite
  base.filter((n) => !n.up && n.key !== "upload" && n.key !== "sch2" && n.key !== "conf2" && !(TILE && (n.key.startsWith("conf") || n.key === "live" || n.key === "sch1"))).forEach((n) => { // Round 2 has no booking: the candidate just joins from the invite mail // the upload is part of "Candidate applies"; Round 2 has no booking, the invite mail has the link
    if (n.key.startsWith("inv")) { const w = n.sub.replace(/^Mail sent /, ""); invWhen[n.key] = w.charAt(0).toUpperCase() + w.slice(1); }
    if (n.key === "jd") n.sub = "HR sets up, job goes live";
    if (n.key === "inv1") n.sub = "Mail, candidate picks a slot";
    if (n.key === "inv2") n.sub = "Mail with the join link";
    if (n.key === "r1") n.label = "Round 1 · Skill Showcase"; // the names the candidate sees in the mails (Round 1 - Skill Showcase, Round 2 - Discovery Call)
    if (n.key === "r2") n.label = "Round 2 · Discovery Call";
    if (n.key === "screen" && TILE) { // the CV is read once, then skills and personal details are picked out side by side and joined again, like the n8n CV template
      spine.push({ key: "readcv", x: 0, y: 0, icon: I.doc, label: "Read CV", sub: "AI reads the uploaded resume", subs: [] });
      spine.push({ key: "cvmerge", x: 0, y: 0, icon: I.list, label: "Combine", sub: "Skills and details together", subs: [] });
    }
    if (n.key === "report" && TILE) spine.push({ key: "evalmerge", x: 0, y: 0, icon: I.list, label: "Combine", sub: "All round scores together", subs: [] }); // every round's score is joined here, then the HR report
    spine.push(n);
    if (n.key === "screen") spine.push(mkIf("if-screen", data.cutoff));
    else if (n.mini) spine.push(mkIf(`if-${n.key}`, n.mini.pass));
  });
  const ups: Node[] = [
    { key: "rev", x: 0, y: 0, up: true, circle: "hr", icon: I.eye, label: "HR review", sub: `Score ${data.reviewFrom} to ${data.cutoff}: you decide`, subs: [] },
    { key: "revrej", x: 0, y: 0, up: true, circle: "bad", icon: I.x, label: "Rejected", sub: "HR rejects it", subs: [] },
  ];
  if (TILE) ups.push({ key: "cv-skills", x: 0, y: 0, up: true, icon: I.setup, label: "Skills", sub: "Skills and experience", subs: [] }, { key: "cv-info", x: 0, y: 0, up: true, icon: I.user, label: "Details", sub: "Name, city, education", subs: [] });
  ups.push({ key: "rejected", x: 0, y: 0, up: true, circle: "bad", icon: I.x, label: "Rejected", sub: "Rejection mail sent", subs: [] }); // one shared end for every score that is too low: all the lines meet here
  const nodes = [...spine, ...ups];
  const edges: E2[] = [];
  spine.forEach((a, i) => { const b = spine[i + 1]; if (b) { const t = a.key.startsWith("if-"); edges.push({ from: a.key, to: b.key, k: t ? "t" : "m", label: t ? (TILE ? `Pass ${a.sub.replace("Score ≥ ", "")}+` : "True") : undefined, sub: t && TILE && b.key.startsWith("inv") ? invWhen[b.key] : undefined }); } });
  if (TILE) {
    const i0 = edges.findIndex((e) => e.from === "readcv" && e.to === "cvmerge");
    if (i0 >= 0) edges.splice(i0, 1);
    if (spine.some((n) => n.key === "evalmerge")) edges.push({ from: "r1", to: "evalmerge", k: "c" });
    edges.push({ from: "readcv", to: "cv-skills", k: "s" }, { from: "readcv", to: "cv-info", k: "s" }, { from: "cv-skills", to: "cvmerge", k: "s" }, { from: "cv-info", to: "cvmerge", k: "s" });
  }
  spine.filter((n) => n.key.startsWith("if-")).forEach((f) => edges.push({ from: f.key, to: "rejected", k: "f", label: TILE ? `Below ${f.key === "if-screen" ? data.reviewFrom : f.sub.replace("Score ≥ ", "")}` : "False" }));
  edges.push({ from: "if-screen", to: "rev", k: "h", label: "HR decides" }, { from: "rev", to: "inv1", k: "a", label: "Approve" }, { from: "rev", to: "revrej", k: "r", label: "Reject" });
  edges.forEach((e) => {
    const scr = e.from === "if-screen";
    if (e.k === "t") e.tip = scr ? `Resume score (out of 10) = Skills ${wt.skills}% + Experience ${wt.experience}% + Projects ${wt.projects}% + Education ${wt.education}%. ${data.cutoff} or more goes to Round 1.` : "Round score (out of 10) = the AI marks every answer, then takes the average. At the passing score or more the candidate moves on.";
    else if (e.k === "f") e.tip = scr ? `Resume score under ${data.reviewFrom} out of 10: the candidate gets the rejection mail.` : "Below the passing score: the candidate gets the rejection mail.";
    else if (e.k === "h") e.tip = `Resume score from ${data.reviewFrom} to ${data.cutoff}: HR reads the resume and decides.`;
    else if (e.k === "a") e.tip = "HR approves the resume: the candidate gets the Round 1 invite.";
    else if (e.k === "r") e.tip = "HR rejects the resume: the candidate gets the rejection mail.";
  });
  const CWD = 220, CHT = 88, IFS = 96;
  const SZ = (n: Node) => (TILE ? { w: 62, h: 62 } : n.key.startsWith("if-") ? { w: IFS, h: IFS } : { w: CWD, h: CHT });
  const ROWH = 310, Y0 = TILE ? 230 : 250;
  const rowsN = spine.filter((n) => n.key.startsWith("inv")).length + 1; // row 1 is the apply and resume steps, then one row per round
  const CH = TILE ? Y0 + 215 : Y0 + (rowsN - 1) * ROWH + 215;
  { // cards run left to right, a new row starts at every invite; rejections hang under their IF
    let row = 0, cx = 56;
    spine.forEach((n, ix) => {
      if (!TILE && n.key.startsWith("inv")) { row += 1; cx = 56; }
      const z = SZ(n); n.x = cx + z.w / 2; n.y = Y0 + row * ROWH; cx += z.w + (TILE ? (spine[ix + 1]?.key.startsWith("inv") || spine[ix + 1]?.key === "evalmerge" ? 100 : spine[ix + 1]?.key === "cvmerge" ? 120 : spine[ix + 1]?.key.startsWith("inv") ? 104 : 46) : 60); // room on the line for "After 1 day"
    });
    const nb = Object.fromEntries(nodes.map((n) => [n.key, n]));
    ups.forEach((n) => {
      if (n.key === "cv-skills" || n.key === "cv-info") { const a = nb.readcv, b = nb.cvmerge; n.x = (a.x + b.x) / 2; n.y = a.y + (n.key === "cv-skills" ? -62 : 62); }
      else if (n.key === "rev") { n.x = TILE ? nb.inv1.x : nb["if-screen"].x; n.y = nb["if-screen"].y - (TILE ? 125 : 175); }
      else if (n.key === "revrej") { n.x = TILE ? nb.rev.x + 125 : nb.rev.x - 290; n.y = nb.rev.y; }
      else { const xs = spine.filter((q) => q.key.startsWith("if-")).map((q) => q.x); n.x = (Math.min(...xs) + Math.max(...xs)) / 2; n.y = Y0 + 150; }
    });
  }
  const byKey = Object.fromEntries(nodes.map((n) => [n.key, n]));
  const [open, setOpen] = useState<string | null>(null);
  const [tip, setTip] = useState<string | null>(null);
  const seq = nodes.filter((n) => !n.up).map((n) => n.key); // the order the workflow runs in
  const [runI, setRunI] = useState(-1);
  const [runKey, setRunKey] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);
  const [burst, setBurst] = useState(0); // click "Selected" for a little celebration
  const stOf = (k: string) => { const i = seq.indexOf(k); return i < 0 ? "x" : i < runI ? "done" : i === runI ? "now" : "wait"; };
  const idxOf = (k: string) => (k.startsWith("cv-") ? seq.indexOf("cvmerge") : seq.indexOf(k)); // the two side-by-side steps light up together with Combine
  const [reduce, setReduce] = useState(false);
  useEffect(() => { setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  useEffect(() => {
    // run the workflow turn by turn, like n8n: each step lights up, then shows a green tick
    if (reduce) { setRunI(seq.length); return; }
    setRunI(-1);
    let i = -1;
    let iv: ReturnType<typeof setInterval> | undefined;
    const t0 = setTimeout(() => { iv = setInterval(() => { i += 1; setRunI(i); if (i >= seq.length && iv) clearInterval(iv); }, 850); }, 1300);
    return () => { clearTimeout(t0); if (iv) clearInterval(iv); };
  }, [runKey, reduce, seq.length]);
  const [pop, setPop] = useState<Pop | null>(null);
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  const CW = Math.max(...nodes.map((n) => n.x + SZ(n).w / 2)) + 190; // room for the line that drops to the next row
  useEffect(() => {
    const fit = () => { // the whole flow fits the screen, wide and tall, at any browser zoom
      const el = box.current;
      const wAvail = (el?.clientWidth ?? document.documentElement.clientWidth) - 24;
      const top = el ? el.getBoundingClientRect().top + window.scrollY : 240;
      const hAvail = window.innerHeight - top - 16;
      setK(Math.max(0.45, Math.min(1.6, wAvail / CW, Math.max(hAvail / CH, 0.62))));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [CW, CH]);
  useEffect(() => {
    if (!pop) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && closePop();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [pop]);
  const frameRef = useRef<HTMLIFrameElement>(null);
  useEffect(() => { // the form moves between pages without a reload, so watch where the popup is
    if (!pop) return;
    const t = window.setInterval(() => {
      try {
        const p = frameRef.current?.contentWindow?.location.pathname ?? "";
        if ((/\/flow\/?$/.test(p) && !(pop.steps && (pop.i ?? 0) < pop.steps.length - 1)) || (pop.title === "JD" && (pop.i ?? 0) >= (pop.steps?.length ?? 1) - 1 && /\/questions\/?$/.test(p))) closePop();
      } catch {}
    }, 300);
    return () => window.clearInterval(t);
  }, [pop]);
  const [stepBusy, setStepBusy] = useState(false);
  const pageBtn = () => {
    const d = frameRef.current?.contentDocument;
    const all = [...(d?.querySelectorAll("button") ?? [])] as HTMLButtonElement[];
    return all.filter((b) => /^(save and continue|save interview flow|publish jd|saving)/i.test((b.textContent || "").trim())).pop();
  };
  const goStep = (to: number) => setPop((p) => (p?.steps ? { ...p, i: to, href: p.steps[to].href, only: p.steps[to].only } : p));
  const stepNext = () => { // press the page's own save, wait until it is done, then show the next step
    if (!pop?.steps) return;
    const i = pop.i ?? 0, last = i >= pop.steps.length - 1, btn = pageBtn();
    if (!btn) { if (!last) goStep(i + 1); return; }
    const p0 = frameRef.current?.contentWindow?.location.pathname;
    setStepBusy(true);
    btn.click();
    if (last) { setTimeout(() => setStepBusy(false), 4000); return; }
    let saw = false; const t0 = Date.now();
    const iv = window.setInterval(() => {
      const b = pageBtn(), p1 = frameRef.current?.contentWindow?.location.pathname;
      const saving = !!b && /^saving/i.test((b.textContent || "").trim());
      if (saving) saw = true;
      if (p1 !== p0 || (saw && !saving) || Date.now() - t0 > 20000) { window.clearInterval(iv); setStepBusy(false); goStep(i + 1); }
    }, 300);
  };
  const closePop = () => { setPop(null); if (data.preview) router.replace("/hr"); else router.refresh(); }; // with no job yet, closing after the JD is made goes to the new job's own flow
  const onFrame = (e: React.SyntheticEvent<HTMLIFrameElement>) => {
    try {
      const w = e.currentTarget.contentWindow, d = e.currentTarget.contentDocument;
      if (!w || !d) return;
      if (/\/flow\/?$/.test(w.location.pathname) && !(pop?.steps && (pop.i ?? 0) < pop.steps.length - 1)) { closePop(); return; }
      if (pop?.title === "JD" && (pop.i ?? 0) >= (pop.steps?.length ?? 1) - 1 && /\/questions\/?$/.test(w.location.pathname)) { closePop(); return; } // the JD ends here: the questions belong to each round
      const st = d.createElement("style");
      st.textContent = "body>header,header.sticky,nav[aria-label='Job setup steps']{display:none!important}main{padding-top:16px!important}main>a:first-child{display:none!important}";
      d.head.appendChild(st);
      setTimeout(() => d.querySelectorAll("a").forEach((a) => { if ((a.textContent || "").trim().startsWith("Back to")) a.style.display = "none"; }), 1200);
      const step = pop?.steps?.[pop.i ?? 0];
      if (pop?.steps) { // one step at a time: our Back / Next / Save below drive the page, so its own save bars are hidden
        setTimeout(() => {
          const hideBars = () => d.querySelectorAll<HTMLElement>("button").forEach((b) => { if (/^(saving|save and continue|save interview flow|publish jd|save draft)/i.test((b.textContent || "").trim()) && b.parentElement) b.parentElement.style.display = "none"; });
          if (step?.round) {
            const btns = [...d.querySelectorAll<HTMLElement>("button")];
            const chip = btns.find((b) => new RegExp(`^\\s*\\d?\\s*round\\s*${step.round}(?!\\d)`, "i").test(b.textContent || ""));
            const add = btns.find((b) => /^\+?\s*add round/i.test((b.textContent || "").trim()));
            if (chip) chip.click();
            let row: HTMLElement | null = add ?? null;
            while (row && chip && !row.contains(chip)) row = row.parentElement;
            if (row && row.parentElement && row.parentElement.tagName !== "FORM" && row.parentElement.children.length <= 2) row = row.parentElement;
            // // the strip of rounds: this popup is for one round only
            if (row) { row.style.display = "none"; if (row.parentElement && row.parentElement.children.length === 1) row.parentElement.style.display = "none"; }
          }
          hideBars();
        }, 800);
      }
      if (pop?.only && pop.only !== "apply" && /\/process\/?$/.test(w.location.pathname)) st.textContent += `section[id^='s-']:not(#s-${pop.only}){display:none!important}`; // a round shows its own settings only
      if (pop?.only === "apply") { // Apply shows two things only: the resume screening and when the Round 1 invitation goes
        st.textContent += "section[id^='s-']:not(#s-CV):not(#s-R1){display:none!important}";
        const trim = () => {
          const sec = d.getElementById("s-R1"), keep = d.querySelector<HTMLElement>("[name='tBook']")?.closest("label,div,fieldset") as HTMLElement | null;
          if (!sec || !keep) return;
          const wrap = (keep.closest("div.sm\\:col-span-2") as HTMLElement | null) ?? keep;
          sec.querySelectorAll<HTMLElement>("*").forEach((x) => { if (!x.hasAttribute("data-inv") && x !== wrap && !wrap.contains(x) && !x.contains(wrap)) x.style.display = "none"; });
          if (!sec.querySelector("[data-inv]")) { const h = d.createElement("p"); h.setAttribute("data-inv", "1"); h.textContent = "Round 1 invitation"; h.style.cssText = "font-weight:800;font-size:18px;margin:0 0 8px"; wrap.parentElement?.insertBefore(h, wrap); }
        };
        setTimeout(trim, 700); setTimeout(trim, 1600);
      }
      if (w.location.hash) setTimeout(() => d.getElementById(w.location.hash.slice(1))?.scrollIntoView(), 150);
    } catch {}
  };

  const rp = (pts: [number, number][], r = 18) => { // straight lines with soft corners
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [px, py] = pts[i - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1];
      const l1 = Math.hypot(cx - px, cy - py) || 1, l2 = Math.hypot(nx - cx, ny - cy) || 1, rr = Math.min(r, l1 / 2, l2 / 2);
      d += ` L${cx + ((px - cx) / l1) * rr} ${cy + ((py - cy) / l1) * rr} Q${cx} ${cy} ${cx + ((nx - cx) / l2) * rr} ${cy + ((ny - cy) / l2) * rr}`;
    }
    return d + ` L${pts[pts.length - 1][0]} ${pts[pts.length - 1][1]}`;
  };
  const path = (e: E2) => {
    const a = byKey[e.from], b = byKey[e.to], za = SZ(a), zb = SZ(b);
    const x1 = a.x + za.w / 2;
    if (TILE) {
      const hw = 31;
      if (e.k === "h") return { d: `M${a.x} ${a.y - hw} C${a.x} ${b.y}, ${a.x} ${b.y}, ${b.x - hw - 4} ${b.y}`, mx: a.x + 1, my: a.y - hw + (b.y - a.y + hw) * 0.45 };
      if (e.k === "f") { const y0 = a.y + hw, y1 = b.y - hw - 4; return { d: `M${a.x} ${y0} C${a.x} ${y1 - 40}, ${b.x} ${y1 - 40}, ${b.x} ${y1}`, mx: (a.x + b.x) / 2, my: (y0 + 3 * (y1 - 40) + 3 * (y1 - 40) + y1) / 8 }; }
      if (e.k === "a") return { d: `M${a.x} ${a.y + hw} L${b.x} ${b.y - hw - 4}`, mx: a.x, my: (a.y + hw + b.y - hw) / 2 };
      if (e.k === "c") { const x0 = a.x, x1c = b.x, yt = a.y - hw, ye = b.y - hw - 4, up = 92; return { d: `M${x0} ${yt} C${x0} ${yt - up}, ${x1c} ${ye - up}, ${x1c} ${ye}`, mx: (x0 + x1c) / 2, my: yt - up * 0.75 }; }
      if (e.k === "s") { const x0 = a.x + hw + 1, x1b = b.x - hw - 4, m = (x0 + x1b) / 2; return { d: `M${x0} ${a.y} C${m} ${a.y}, ${m} ${b.y}, ${x1b} ${b.y}`, mx: m, my: (a.y + b.y) / 2 }; }
      return { d: `M${a.x + hw + 1} ${a.y} L${b.x - hw - 4} ${b.y}`, mx: (a.x + b.x) / 2, my: a.y };
    }
    if (e.k === "h") { const y1 = a.y - za.h / 2, y2 = b.y + zb.h / 2 + 3; return { d: `M${a.x} ${y1} L${b.x} ${y2}`, mx: a.x, my: (y1 + y2) / 2 }; }
    if (e.k === "f") { const y1 = a.y + za.h / 2, y2 = b.y - zb.h / 2 - 3; return { d: `M${a.x} ${y1} L${b.x} ${y2}`, mx: a.x, my: (y1 + y2) / 2 }; }
    if (e.k === "r") { const xs = a.x - za.w / 2, xe2 = b.x + zb.w / 2 + 3; return { d: `M${xs} ${a.y} L${xe2} ${b.y}`, mx: (xs + xe2) / 2, my: a.y }; }
    if (b.y > a.y + 60) { // down to the next row
      const xe = a.x + 48 + 125, yb = b.y - zb.h / 2 - 3, ye = b.y - 80;
      return { d: rp([[x1, a.y], [xe, a.y], [xe, ye], [b.x, ye], [b.x, yb]]), mx: e.k === "a" ? xe : (x1 + xe) / 2, my: e.k === "a" ? a.y + 60 : a.y };
    }
    const x2 = b.x - zb.w / 2 - 4;
    return { d: `M${x1 + 1} ${a.y} L${x2} ${b.y}`, mx: (x1 + x2) / 2, my: a.y };
  };
  const op = open ? byKey[open] : null;
  const SIMPLE = false; // the whole process as one simple line of steps
  const bk = (k: string) => base.find((n) => n.key === k);
  const goOf = (k: string) => () => { const n = bk(k), g = n?.subs[0]; if (!n || !g || (data.preview && k !== "jd")) return; if (g.steps) setPop({ href: g.steps[0].href, title: n.label, only: g.steps[0].only, steps: g.steps, i: 0 }); else if (g.href) setPop({ href: g.href, title: n.label }); };
  type Stp = { key: string; pop?: string; icon: string; label: string; sub: string; ai?: boolean; mail?: boolean; look: "green" | "soft" | "blue" | "amber" | "plain"; flow?: { icon?: string; mail?: boolean; t: string; s?: string }[]; tags?: { t: string; c: "g" | "y" | "r" }[] };
  const steps: Stp[] = [
    { key: "live", pop: "jd", icon: I.globe, label: "Job live", sub: "HR sets the JD, candidates can apply", look: "green" },
    { key: "apply", icon: I.user, label: "Apply", sub: "Fills the form, uploads a resume", look: "soft" },
    { key: "screen", icon: I.doc, label: "Resume check", sub: "Right after the candidate applies", ai: true, look: "green", flow: [{ icon: I.doc, t: "Resume is read", s: "skills, experience, projects" }, { icon: I.setup, t: "AI scores it", s: "out of 10" }], tags: [{ t: `${data.cutoff} to 10 · next`, c: "g" }, ...(data.cutoff > data.reviewFrom ? [{ t: `${data.reviewFrom} to ${data.cutoff} · HR decides`, c: "y" as const }] : []), { t: `0 to ${data.reviewFrom} · reject mail`, c: "r" }] },
    ...base.filter((n, ) => n.mini).map((r, ri): Stp => ({ key: r.key, icon: r.icon, label: r.label, sub: r.sub.replace("AI interview · ", ""), ai: true, look: "blue", flow: [{ mail: true, t: "Invite mail", s: (bk(`inv${ri + 1}`)?.sub ?? "").replace("Mail sent ", "sent ") }, { icon: I.cal, t: "Candidate books a slot" }, { mail: true, t: "Confirmation mail", s: "slot and interview link" }, { icon: r.icon, t: "AI interview", s: "marks every answer" }], tags: [{ t: `${r.mini!.pass} to 10 · next`, c: "g" }, { t: `0 to ${r.mini!.pass} · reject mail`, c: "r" }] })),
    { key: "report", icon: I.chart, label: "HR report", sub: "Scores, answers, recording", look: "amber" },
    { key: "sel", icon: I.mail, label: "Selected", sub: "Selection mail sent", mail: true, look: "plain" },
  ];
  const LOOK = { green: { bg: "linear-gradient(145deg,#34d399,#059669)", fg: "#fff", ring: "#6ee7b7" }, soft: { bg: "#f5f3ff", fg: "#7c3aed", ring: "#ddd6fe" }, blue: { bg: "linear-gradient(145deg,#38bdf8,#2563eb)", fg: "#fff", ring: "#bae6fd" }, amber: { bg: "linear-gradient(145deg,#fbbf24,#d97706)", fg: "#fff", ring: "#fde68a" }, plain: { bg: "#fff", fg: "#059669", ring: "#6ee7b7" } };
  const TAG = { g: "bg-emerald-100 text-emerald-700", y: "bg-amber-100 text-amber-700", r: "bg-rose-100 text-rose-600" };
  const simple = (
    <div className="mx-auto mt-10 max-w-[1700px] overflow-x-auto px-4 pb-8">
      <div className="mx-auto flex min-w-[960px] items-start justify-center">
        {steps.map((t, i) => {
          const st = stOf(t.key), L = LOOK[t.look], ran = idxOf(t.key) >= 0 && idxOf(t.key) <= runI;
          const act = t.key === "sel" ? () => setBurst((b) => b + 1) : goOf(t.pop ?? t.key);
          return (
            <Fragment key={t.key}>
              {i > 0 && <div className="mt-[34px] h-0 w-7 shrink-0 border-t-2 transition-colors duration-500" style={{ borderColor: ran ? "#10b981" : "#c4b5fd" }} />}
              <div className="fs-pop2 flex min-w-[130px] max-w-[190px] flex-1 flex-col items-center text-center transition-opacity duration-500" style={{ opacity: st === "wait" ? 0.5 : 1, animationDelay: `${i * 90}ms` }}>
                <button type="button" onClick={act} aria-label={`${t.label}: ${t.sub}`} className={`relative grid h-[68px] w-[68px] place-items-center rounded-full outline-none transition hover:-translate-y-0.5 hover:shadow-xl ${st === "now" ? "fs-bump" : ""}`} style={{ background: L.bg, color: L.fg, border: `2px solid ${L.ring}`, boxShadow: st === "now" ? `0 0 0 7px ${L.ring}` : "0 10px 22px -12px rgba(15,23,42,.45)" }}>
                  {st === "now" && <span className="fs-ripple pointer-events-none absolute inset-0 rounded-full" style={{ border: `3px solid ${L.ring}` }} />}
                  {t.mail && t.key === "sel" ? <GmailIcon size={36} /> : <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={t.icon} /></svg>}
                  {t.ai && <span className="fs-ai absolute -right-3 -top-2 z-10 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white shadow">AI</span>}
                  {t.mail && t.key !== "sel" && <span className="absolute -bottom-1 -right-1 grid h-[24px] w-[24px] place-items-center rounded-full border border-slate-200 bg-white shadow-sm"><GmailIcon size={15} /></span>}
                </button>
                <span className="mt-3 block text-[15px] font-extrabold leading-tight text-ink">{t.label}</span>
                <span className="mt-1 block px-1 text-[12px] font-medium leading-snug text-ink/55">{t.sub}</span>
                {t.flow && <span className="mt-3 flex w-full max-w-[170px] flex-col items-start text-left">
                  {t.flow.map((f, q) => (
                    <span key={f.t} className="fs-fade relative flex w-full items-start gap-2 pb-3 last:pb-0" style={{ animationDelay: `${600 + i * 120 + q * 100}ms` }}>
                      {q < t.flow!.length - 1 && <span className="absolute left-[12px] top-[26px] h-[calc(100%-22px)] border-l-2 border-dashed border-violet-300" />}
                      <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full border border-slate-200 bg-white shadow-sm">{f.mail ? <GmailIcon size={15} /> : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#7c3aed" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={f.icon} /></svg>}</span>
                      <span className="min-w-0"><span className="block text-[12px] font-bold leading-tight text-ink">{f.t}</span>{f.s && <span className="block text-[11px] leading-snug text-ink/50">{f.s}</span>}</span>
                    </span>
                  ))}
                </span>}
                {t.tags && <span className="mt-2 flex flex-col items-center gap-1">{t.tags.map((g) => <span key={g.t} className={`whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold ${TAG[g.c]}`}>{g.t}</span>)}</span>}
              </div>
            </Fragment>
          );
        })}
      </div>
      {burst > 0 && <div key={burst} className="pointer-events-none relative mx-auto h-0 w-0" aria-hidden>
        {Array.from({ length: 34 }).map((_, i) => { const ang = (i * 137.5 * Math.PI) / 180, dist = 90 + ((i * 53) % 110); return <span key={i} className="fs-burst absolute text-[22px]" style={{ ["--dx" as string]: `${Math.cos(ang) * dist}px`, ["--dy" as string]: `${Math.sin(ang) * dist - 60}px`, ["--rot" as string]: `${(i % 2 ? 1 : -1) * (120 + i * 9)}deg`, animationDelay: `${(i % 6) * 40}ms` } as React.CSSProperties}>{["🌸", "🌼", "🎉", "✨", "💐", "🌺"][i % 6]}</span>; })}
      </div>}
    </div>
  );

  return (
    <div>
      <style>{`
        @keyframes fs-pop{from{opacity:0;transform:translateX(-50%) scale(.6)}to{opacity:1;transform:translateX(-50%) scale(1)}}
        @keyframes fs-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
        @keyframes fs-run{to{stroke-dashoffset:-30}}
        @keyframes fs-fade{from{opacity:0}to{opacity:1}}
        @keyframes fs-glow{0%,100%{box-shadow:0 14px 30px -10px rgba(5,150,105,.55),0 0 0 0 rgba(16,185,129,.45)}50%{box-shadow:0 14px 30px -10px rgba(5,150,105,.55),0 0 0 14px rgba(16,185,129,0)}}
        @keyframes fs-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
        @keyframes fs-bd{from{opacity:0}to{opacity:1}}
        .fs-bd{animation:fs-bd .25s ease-out}
        @keyframes fs-modal{from{opacity:0;transform:translateY(28px) scale(.94)}to{opacity:1;transform:none}}
        .fs-modal{animation:fs-modal .4s cubic-bezier(.2,.9,.3,1.15)}
        @keyframes fs-ripple{0%{transform:scale(1);opacity:.65}100%{transform:scale(1.7);opacity:0}}
        @keyframes fs-tick{0%{transform:scale(0) rotate(-40deg)}70%{transform:scale(1.3)}100%{transform:scale(1)}}
        @keyframes fs-bump{0%{transform:scale(.9)}45%{transform:scale(1.18)}100%{transform:scale(1)}}
        .fs-ripple{animation:fs-ripple 1.3s ease-out infinite}.fs-tick{animation:fs-tick .5s cubic-bezier(.2,.9,.3,1.3) backwards}.fs-bump{animation:fs-bump .6s cubic-bezier(.2,.9,.3,1.3)}
        @keyframes fs-burst{0%{opacity:1;transform:translate(0,0) scale(.4) rotate(0deg)}70%{opacity:1}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1.25) rotate(var(--rot))}}
        .fs-burst{animation:fs-burst 1.7s cubic-bezier(.15,.7,.3,1) forwards}
        @keyframes fs-flow{to{stroke-dashoffset:-32}}
        .fs-flow{animation:fs-flow 1.2s linear infinite}
        @keyframes fs-comet{from{stroke-dashoffset:.07}to{stroke-dashoffset:-.93}}
        .fs-comet{animation:fs-comet 2.4s linear infinite}
        @keyframes fs-spin{to{transform:rotate(360deg)}}
        @keyframes fs-aipulse{0%{transform:scale(.85);opacity:.7}100%{transform:scale(1.7);opacity:0}}
        @keyframes fs-shine{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}
        .fs-ai{background:linear-gradient(110deg,#7c3aed,#2563eb,#06b6d4,#7c3aed);background-size:250% 100%;animation:fs-shine 3s ease-in-out infinite}
        @keyframes fs-bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
        @keyframes fs-ring{0%{box-shadow:0 0 0 0 rgba(16,185,129,.55)}100%{box-shadow:0 0 0 12px rgba(16,185,129,0)}}
        .fs-bar{transform-origin:left}.fs-seq .fs-bar{animation:fs-bar .9s .5s cubic-bezier(.2,.8,.2,1) backwards}
        .fs-seq span.grid{animation:fs-ring 1.1s ease-out 2}
        .fs-seq>*{animation:fs-pop2 .55s cubic-bezier(.2,.9,.3,1.2) backwards}.fs-seq>*:nth-child(2){animation-delay:.25s}.fs-seq>*:nth-child(3){animation-delay:.5s}.fs-seq>*:nth-child(4){animation-delay:.75s}.fs-seq>*:nth-child(5){animation-delay:1s}.fs-seq>*:nth-child(6){animation-delay:1.25s}.fs-seq>*:nth-child(7){animation-delay:1.5s}
        @keyframes fs-pop2{from{opacity:0;transform:scale(.7) translateY(8px)}to{opacity:1;transform:none}}
        .fs-pop2{animation:fs-pop2 .55s cubic-bezier(.2,.9,.3,1.3) backwards}
        .fs-pop{animation:fs-pop .55s cubic-bezier(.2,.9,.3,1.3) backwards}
        .fs-draw{stroke-dasharray:1;animation:fs-draw .9s ease-out backwards}
        .fs-run{animation:fs-run 1.1s linear infinite}
        .fs-fade{animation:fs-fade .6s ease-out backwards}
        .fs-glow{animation:fs-glow 2.2s ease-in-out infinite}
        .fs-bob{animation:fs-bob 3s ease-in-out infinite}
        @media (prefers-reduced-motion:reduce){.fs-ripple,.fs-tick,.fs-bump,.fs-flow,.fs-comet,.fs-ai,.fs-bd,.fs-modal,.fs-pop,.fs-pop2,.fs-draw,.fs-run,.fs-fade,.fs-glow,.fs-bob{animation:none}}
      `}</style>
      {SIMPLE ? simple : <div ref={box} className={`relative mx-auto mt-4 max-w-[2600px] px-3 ${k <= 0.451 ? "overflow-x-auto overflow-y-hidden" : "overflow-hidden"}`} style={{ height: CH * k + 16 }}>
        
        <div className="mx-auto relative overflow-hidden" style={{ width: CW * k, height: CH * k }}><div className="relative" style={{ width: CW, height: CH, zoom: k }}>
          <svg width={CW} height={CH} className="absolute inset-0" aria-hidden>
            <defs>
              {[["ah", "#a78bfa"], ["ahn", "#e11d48"], ["ahs", "#10b981"], ["ahh", "#d97706"]].map(([id, c]) => <marker key={id} id={id} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1l8 4-8 4z" fill={c} /></marker>)}
            </defs>
            {byKey.jd && <path className="fs-fade" transform={TILE ? "translate(79 0)" : undefined} d={`M${byKey.jd.x - 142} ${byKey.jd.y - 20} L${byKey.jd.x - 158} ${byKey.jd.y + 6} H${byKey.jd.x - 148} L${byKey.jd.x - 152} ${byKey.jd.y + 22} L${byKey.jd.x - 134} ${byKey.jd.y - 4} H${byKey.jd.x - 144} Z`} fill="#7c3aed" />}
            {edges.map((e, q) => {
              const p = path(e);
              const live = e.k === "m" || e.k === "t";
              const ran = live && idxOf(e.to) >= 0 && idxOf(e.to) <= runI;
              const c = e.k === "f" || e.k === "r" ? "#e11d48" : e.k === "h" ? "#d97706" : e.k === "a" || e.k === "t" || ran ? "#10b981" : "#a78bfa";
              const mk = `url(#${c === "#e11d48" ? "ahn" : c === "#d97706" ? "ahh" : c === "#10b981" ? "ahs" : "ah"})`;
              return (
                <g key={`${e.from}-${e.to}`}>
                  <path d={p.d} pathLength={1} fill="none" stroke={c} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" markerEnd={mk} className="fs-draw" style={{ animationDelay: `${q * 110}ms` }} />
                  {live && !TILE && <path d={p.d} fill="none" stroke={c} strokeOpacity=".9" strokeWidth="3.6" strokeLinecap="round" strokeDasharray="1 15" className="fs-flow" />}
                  {live && !TILE && <path d={p.d} pathLength={1} fill="none" stroke={c} strokeWidth="6" strokeLinecap="round" strokeDasharray="0.07 0.93" className="fs-comet" style={{ animationDelay: `${(q % 5) * 260}ms`, filter: `drop-shadow(0 0 4px ${c})` }} />}
                  {ran && idxOf(e.to) === runI && <path d={p.d} fill="none" stroke="#10b981" strokeWidth="3.6" strokeLinecap="round" strokeDasharray="1 29" className="fs-run" style={{ animationDelay: `${q * 110 + 900}ms` }} />}
                </g>
              );
            })}
            {nodes.filter(() => false).map((n) => { const x = n.x + SZ(n).w / 2 + 3; return (
              <g key={`pl-${n.key}`} className="fs-fade"><path d={`M${x} ${n.y} L${x + 22} ${n.y}`} stroke="#a78bfa" strokeWidth="2" strokeLinecap="round" /><circle cx={x + 33} cy={n.y} r="11" fill="#fff" stroke="#a78bfa" strokeWidth="1.8" /><path d={`M${x + 27} ${n.y} h12 M${x + 33} ${n.y - 6} v12`} stroke="#a78bfa" strokeWidth="1.8" strokeLinecap="round" /></g>
            ); })}
          </svg>
          {edges.filter((e) => e.label).map((e) => {
            const p = path(e), id = `${e.from}-${e.to}`;
            const tone = e.k === "f" || e.k === "r" ? "bg-rose-400" : e.k === "h" ? "bg-amber-400" : "bg-emerald-500";
            const above = TILE && e.k === "t"; // the delay before an invite is written above the line
            return (
              <div key={`l-${id}`} className="fs-fade absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ left: p.mx, top: above ? p.my - 20 : p.my, animationDelay: "700ms" }}>
                <button type="button" aria-expanded={tip === id} onClick={() => setTip(tip === id ? null : id)} className={above ? "cursor-pointer whitespace-nowrap text-[15.5px] font-extrabold text-emerald-700 hover:underline" : `cursor-pointer whitespace-nowrap rounded-md px-2.5 py-0.5 text-[14px] font-bold text-white shadow-sm hover:shadow-md ${tone}`}>{e.label}</button>
                {TILE && e.sub && <span className="pointer-events-none absolute left-1/2 top-[30px] -translate-x-1/2 whitespace-nowrap text-[13.5px] font-semibold text-ink/55">{e.sub}</span>}
                {tip === id && e.tip && <span role="note" className="absolute left-1/2 top-full z-20 mt-1 w-64 -translate-x-1/2 rounded-2xl bg-ink px-3.5 py-2.5 text-left text-[12px] font-medium leading-snug text-white shadow-xl">{e.tip}</span>}
              </div>
            );
          })}
          {(() => {
            const lanes = false ? nodes.filter((n) => (n.bands && n.crit) || n.mini) : [];
            if (!lanes.length) return null;
            const chip = (ic: string, t1: string, t2: string, tone: string) => (
              <div className="flex w-[104px] flex-col items-center gap-1 text-center">
                <span className={`grid h-12 w-12 place-items-center rounded-2xl border-2 bg-white shadow-sm ${tone}`}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ic} /></svg></span>
                <span className="text-[11px] font-extrabold leading-tight text-ink/75">{t1}</span>
                <span className="text-[10px] font-medium leading-tight text-ink/45">{t2}</span>
              </div>
            );
            const arr = <svg width="34" height="12" viewBox="0 0 34 12" className="mt-[18px] shrink-0" aria-hidden><path d="M0 6h29" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" /><path d="M25 1.5L31 6l-6 4.5" fill="none" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
            const diamond = (t: string) => (
              <div className="flex w-[104px] flex-col items-center gap-1 text-center">
                <span className="grid h-12 w-12 rotate-45 place-items-center rounded-xl border-2 border-emerald-300 bg-white shadow-sm"><b className="-rotate-45 text-[13px] font-extrabold text-ink/80">{t}</b></span>
                <span className="text-[13px] font-extrabold leading-tight text-ink/80">Passing?</span>
              </div>
            );
            return (
              <>
                <div className="absolute text-[13px] font-extrabold uppercase tracking-wide text-ink/45" style={{ left: 40, top: MAINY + 318 }}>How each score works</div>
                {lanes.map((n, li) => {
                  const st = stOf(n.key);
                  const top = MAINY + 350 + li * 108;
                  const b = n.bands, m = n.mini;
                  const tot = (n.crit?.chips ?? []).reduce((a, c) => a + (Number(c.v) || 0), 0) || 1;
                  const parts = (n.crit?.chips ?? []).map((c) => `${c.l} ${Math.round((Number(c.v) || 0) / tot * 100)}%`).join(" · ");
                  return (
                    <div key={`lane-${n.key}-${st === "now" ? runI : "x"}`} className={`pointer-events-none absolute flex items-start gap-1 rounded-2xl border border-slate-200 bg-white/80 py-3 pl-5 pr-6 transition-opacity duration-500 ${st === "now" ? "fs-seq" : ""}`} style={{ left: 40, top, opacity: st === "wait" ? 0.5 : 1 }}>
                      <div className="flex h-[88px] w-[150px] shrink-0 flex-col justify-center pr-3"><span className="text-[15px] font-extrabold text-ink">{n.label}</span><span className="text-[12px] font-medium text-ink/50">{b ? "Score out of 10" : `${m!.q} questions`}</span></div>
                      {b ? (<>
                        {chip(I.doc, "Resume", "read by AI", "border-sky-200 text-sky-600")}{arr}
                        {chip(I.setup, "AI scores", parts, "border-violet-200 text-violet-600")}{arr}
                        {chip(I.chart, "Score", "out of 10", "border-amber-200 text-amber-600")}{arr}
                        <div className="flex w-[300px] flex-col gap-1.5 pt-1">
                          <div className="flex h-8 overflow-hidden rounded-full text-[12px] font-extrabold text-white">
                            <span className="grid place-items-center bg-rose-400" style={{ width: `${b.rev * 10}%` }}>0-{b.rev}</span>
                            {b.cut > b.rev && <span className="grid place-items-center bg-amber-400" style={{ width: `${(b.cut - b.rev) * 10}%` }}>{b.rev}-{b.cut}</span>}
                            <span className="grid place-items-center bg-emerald-500" style={{ width: `${(10 - b.cut) * 10}%` }}>{b.cut}-10</span>
                          </div>
                          <div className="flex text-[12px] font-bold"><span className="text-rose-500" style={{ width: `${b.rev * 10}%` }}>Reject</span>{b.cut > b.rev && <span className="text-amber-600" style={{ width: `${(b.cut - b.rev) * 10}%` }}>HR</span>}<span className="text-emerald-600">Pass</span></div>
                        </div>
                      </>) : (<>
                        {chip(I.help, `${m!.q} questions`, "one by one", "border-sky-200 text-sky-600")}{arr}
                        {chip(I.setup, "AI marks", "each out of 10", "border-violet-200 text-violet-600")}{arr}
                        {chip(I.chart, "Average", "= round score", "border-amber-200 text-amber-600")}{arr}
                        {diamond(`${m!.pass}+`)}
                        <span className="ml-3 mt-3 rounded-full bg-emerald-100 px-3 py-1 text-[13px] font-extrabold text-emerald-700">Pass &rarr; next step</span>
                      </>)}
                    </div>
                  );
                })}
              </>
            );
          })()}
          {nodes.filter((n) => false && n.bands && n.crit).map((n) => {
            const b = n.bands!, ch = n.crit!.chips ?? [], tot = ch.reduce((a, c) => a + (Number(c.v) || 0), 0) || 1;
            const cols = ["bg-sky-400", "bg-violet-400", "bg-amber-400", "bg-emerald-400"];
            const st = stOf(n.key);
            return (
              <div key={`score-${n.key}-${st === "now" ? runI : "x"}`} className={`pointer-events-none absolute rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-sm transition-opacity duration-500 ${st === "now" ? "fs-seq" : ""}`} style={{ left: n.x + 70, top: n.y + 105, width: 300, opacity: st === "wait" ? 0.45 : 1 }}>
                <div className="text-[11px] font-extrabold uppercase tracking-wide text-ink/50">How the resume score is made</div>
                <div className="mt-2 space-y-1.5">
                  {ch.map((c, i) => (
                    <div key={c.l} className="flex items-center gap-2 text-[11px] font-bold text-ink/70">
                      <span className="w-[68px]">{c.l}</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className={`fs-bar block h-full rounded-full ${cols[i % 4]}`} style={{ width: `${Math.round((Number(c.v) || 0) / tot * 100)}%` }} /></span>
                      <span className="w-8 text-right text-ink/45">{Math.round((Number(c.v) || 0) / tot * 100)}%</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 text-[11px] font-bold text-ink/70">Score out of 10 decides</div>
                <div className="mt-1.5 flex h-6 overflow-hidden rounded-full text-[10px] font-extrabold text-white">
                  <span className="grid place-items-center bg-rose-400" style={{ width: `${b.rev * 10}%` }}>0-{b.rev} Reject</span>
                  {b.cut > b.rev && <span className="grid place-items-center bg-amber-400" style={{ width: `${(b.cut - b.rev) * 10}%` }}>HR</span>}
                  <span className="grid place-items-center bg-emerald-500" style={{ width: `${(10 - b.cut) * 10}%` }}>{b.cut}-10 Pass</span>
                </div>
              </div>
            );
          })}
          {nodes.filter((n) => SHOW_DETAIL && n.mini).map((n) => {
            const m = n.mini!;
            const lx = n.x - (m.resume ? -22 : 195);
            const chip = (ic: string, t1: string, t2: string, tone: string) => (
              <div className="flex w-[70px] flex-col items-center gap-1 text-center">
                <span className={`grid h-11 w-11 place-items-center rounded-2xl border-2 bg-white shadow-sm ${tone}`}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ic} /></svg></span>
                <span className="text-[13px] font-extrabold leading-tight text-ink/80">{t1}</span>
                <span className="text-[11px] font-medium leading-tight text-ink/50">{t2}</span>
              </div>
            );
            const arr = (c = "#94a3b8") => <svg width="22" height="12" viewBox="0 0 22 12" className="mt-[16px] shrink-0" aria-hidden><path d="M0 6h17" stroke={c} strokeWidth="2" strokeLinecap="round" /><path d="M13 1.5L19 6l-6 4.5" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
            const tag = (t: string, cls: string, c: string) => (
              <div className="flex items-center gap-1">
                <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden><path d="M0 6h11" stroke={c} strokeWidth="2" strokeLinecap="round" /><path d="M8 1.5L13 6l-5 4.5" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-extrabold ${cls}`}>{t}</span>
              </div>
            );
            return (
              <div key={`mini-${n.key}-${stOf(n.key) === "now" ? runI : "x"}`} className={`pointer-events-none absolute flex items-start transition-opacity duration-500 ${stOf(n.key) === "now" ? "fs-seq" : ""}`} style={{ left: lx, top: n.y - 52 - 92, width: 420, height: 92, opacity: stOf(n.key) === "wait" ? 0.4 : 1 }}>
                {m.resume ? chip(I.doc, "Resume", "read by AI", "border-sky-200 text-sky-600") : chip(I.help, `${m.q} questions`, "one by one", "border-sky-200 text-sky-600")}
                {arr()}
                {m.resume ? chip(I.setup, "AI scores", "out of 10", "border-violet-200 text-violet-600") : chip(I.setup, "AI marks", "each out of 10", "border-violet-200 text-violet-600")}
                {arr()}
                {m.resume ? null : chip(I.chart, "Average", "= round score", "border-amber-200 text-amber-600")}
                {m.resume ? null : arr()}
                <div className="flex w-[66px] flex-col items-center gap-1 text-center">
                  <span className="grid h-11 w-11 rotate-45 place-items-center rounded-xl border-2 border-slate-300 bg-white shadow-sm"><b className="-rotate-45 text-[13px] font-extrabold text-ink/80">{m.pass}+</b></span>
                  <span className="text-[11px] font-extrabold leading-tight text-ink/75">Passing?</span>
                </div>
                {(() => { const tx = byKey[m.to].x - lx, sx = (m.resume ? 70 * 2 + 22 * 2 : 70 * 3 + 22 * 3) + 33 + 26, sy = 22, ey = 102; return (
                  <svg className="absolute left-0 top-0 overflow-visible" width="700" height="110" aria-hidden>
                    <path d={`M${sx} ${sy} C${tx} ${sy}, ${tx} ${ey - 50}, ${tx} ${ey}`} fill="none" stroke="#10b981" strokeWidth="2.4" strokeLinecap="round" />
                    <path d={`M${tx - 6} ${ey - 9} L${tx} ${ey} L${tx + 6} ${ey - 9}`} fill="none" stroke="#10b981" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                    {!m.resume && <foreignObject x={sx + 8} y={sy - 12} width="60" height="24"><span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700">Pass</span></foreignObject>}
                  </svg>); })()}
              </div>
            );
          })}
          {false && (() => {
            const tl = nodes.filter((n) => n.when);
            if (!tl.length) return null;
            const ty = MAINY + 350;
            return (
              <>
                <span className="fs-fade pointer-events-none absolute text-[11px] font-extrabold uppercase tracking-wide text-ink/40" style={{ left: tl[0].x - 108, top: ty - 36, animationDelay: "900ms" }}>Timeline</span>
                <div className="fs-fade pointer-events-none absolute h-[3px] rounded-full bg-brand-200" style={{ left: tl[0].x, top: ty, width: tl[tl.length - 1].x - tl[0].x, animationDelay: "900ms" }} />
                {tl.map((n) => (
                  <div key={`tl-${n.key}`} className="fs-fade pointer-events-none absolute flex flex-col items-center" style={{ left: n.x - 120, top: ty - 7, width: 240, animationDelay: `${nodes.indexOf(n) * 90 + 900}ms` }}>
                    <span className="h-[17px] w-[17px] rounded-full border-[3px] border-brand-500 bg-white" />
                    <span className="mt-1.5 text-center text-[12.5px] font-semibold leading-snug text-ink/65">{n.when}</span>
                  </div>
                ))}
              </>
            );
          })()}
          <div className="fs-fade pointer-events-none absolute flex items-center gap-4 rounded-3xl border border-violet-200 bg-white/90 py-3 pl-4 pr-6 shadow-[0_18px_40px_-24px_rgba(91,61,240,0.55)]" style={{ left: 330, top: 28, animationDelay: "300ms", display: TILE ? "none" : undefined }}>
            <span className="relative grid h-[72px] w-[72px] shrink-0 place-items-center">
              <span className="absolute inset-0 rounded-full border-2 border-violet-300" style={{ animation: "fs-aipulse 2.4s ease-out infinite" }} />
              <span className="absolute inset-0 rounded-full border-2 border-sky-300" style={{ animation: "fs-aipulse 2.4s ease-out 1.2s infinite" }} />
              <span className="absolute inset-0 rounded-full" style={{ background: "conic-gradient(from 0deg,#7c3aed,#2563eb,#06b6d4,#7c3aed)", animation: "fs-spin 4s linear infinite", WebkitMask: "radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px))", mask: "radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px))" }} />
              <span className="grid h-[56px] w-[56px] place-items-center rounded-full bg-gradient-to-br from-violet-50 to-sky-50 text-violet-600"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={BOT} /></svg></span>
            </span>
            <span>
              <span className="block text-[17px] font-extrabold leading-tight text-ink">AI interviewer</span>
              <span className="mt-0.5 block text-[13px] font-medium leading-snug text-ink/60">Scores the resume, then asks, listens and marks<br />every answer out of 10 in each round.</span>
            </span>
          </div>
          {burst > 0 && byKey.sel && (
            <div key={burst} className="pointer-events-none absolute z-30" style={{ left: byKey.sel.x, top: byKey.sel.y }} aria-hidden>
              {Array.from({ length: 34 }).map((_, i) => {
                const ang = (i * 137.5 * Math.PI) / 180, dist = 90 + ((i * 53) % 110);
                const em = ["🌸", "🌼", "🎉", "✨", "💐", "🌺"][i % 6];
                return <span key={i} className="fs-burst absolute text-[22px]" style={{ ["--dx" as string]: `${Math.cos(ang) * dist}px`, ["--dy" as string]: `${Math.sin(ang) * dist - 60}px`, ["--rot" as string]: `${(i % 2 ? 1 : -1) * (120 + i * 9)}deg`, animationDelay: `${(i % 6) * 40}ms` } as React.CSSProperties}>{em}</span>;
              })}
            </div>
          )}
          {nodes.map((n, ni) => {
            const z = SZ(n), st = stOf(n.key), isSel = n.key === "sel", isIf = n.key.startsWith("if-");
            const TONE: Record<string, { bd: string; bg: string; fg: string }> = {
              jd: { bd: "#c7d2fe", bg: "#eef2ff", fg: "#4f46e5" },
              apply: { bd: "#ddd6fe", bg: "#f5f3ff", fg: "#7c3aed" },
              upload: { bd: "#bae6fd", bg: "#e0f2fe", fg: "#0284c7" },
              screen: { bd: "#6ee7b7", bg: "#d1fae5", fg: "#059669" },
              report: { bd: "#fde68a", bg: "#fffbeb", fg: "#b45309" },
              round: { bd: "#bae6fd", bg: "#e0f2fe", fg: "#0369a1" },
              bad: { bd: "#fda4af", bg: "#ffe4e6", fg: "#e11d48" },
              hr: { bd: "#fcd34d", bg: "#fef3c7", fg: "#d97706" },
              iff: { bd: "#6ee7b7", bg: "#d1fae5", fg: "#059669" },
            };
            const T = isIf ? TONE.iff : n.circle === "mail" ? { bd: MC(n.key).bd, bg: MC(n.key).bg, fg: MC(n.key).fg } : n.circle === "bad" ? TONE.bad : n.circle === "hr" ? TONE.hr : TONE[n.key] ?? TONE.round;
            const src = isIf ? byKey[n.key.slice(3)] : n;
            const go = src.subs[0];
            const openGo = () => { if (!go) return; if (go.steps) setPop({ href: go.steps[0].href, title: src.label, only: go.steps[0].only, steps: go.steps, i: 0 }); else if (go.href) setPop({ href: go.href, title: src.label }); };
            let act: (() => void) | null = null;
            if (isSel) act = () => setBurst((b) => b + 1);
            else if (src.circle === "mail") { if (go && !data.preview) act = openGo; }
            else if (!src.circle) act = () => { if (data.preview && src.key !== "jd") return; openGo(); };
            const label = isSel ? "Selected" : n.label;
            const sub = isSel ? "Selection mail sent" : n.sub.split("|").join(" · ");
            const mail = n.icon === I.mail && !isSel;
            const bad = n.circle === "bad", hr = n.circle === "hr";
            const comb = n.key === "cvmerge" || n.key === "evalmerge";
            const ai = !!n.mini || n.key === "screen" || n.key === "readcv" || n.key.startsWith("cv-");
            const invite = n.key.startsWith("inv");
            const solid = ai || n.key === "report" || hr || n.key === "live" || n.key.startsWith("sch");
            const GRAD: Record<string, string> = { live: "linear-gradient(145deg,#34d399,#059669)", screen: "linear-gradient(145deg,#34d399,#059669)", report: "linear-gradient(145deg,#fbbf24,#d97706)", rev: "linear-gradient(145deg,#fcd34d,#f59e0b)" };
            const grad = n.key.startsWith("sch") ? "linear-gradient(145deg,#22d3ee,#0891b2)" : GRAD[n.key] ?? "linear-gradient(145deg,#38bdf8,#2563eb)";
            const iconBg = solid ? grad : bad ? "#ffe4e6" : mail ? (invite ? "#ecfdf5" : "#fff") : T.bg;
            const iconBd = mail && !bad ? `1px solid ${invite ? "#bbf7d0" : "#e2e8f0"}` : "none";
            const ports = (<><i className="absolute -left-[5px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-[#4b5060]" /><i className="absolute -right-[5px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-[#4b5060]" /></>);
            const ripple = st === "now" && <span className="fs-ripple pointer-events-none absolute inset-0 rounded-[inherit]" style={{ border: `3px solid ${T.fg}` }} />;
            if (TILE) {
              const tbody = (
                <>
                  {ripple}
                  {ai && <span className="fs-ai absolute -right-3 -top-2.5 z-10 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow">AI</span>}
                  {isIf ? <b className="text-[17px] font-extrabold text-emerald-600">≥ {n.sub.replace("Score ≥ ", "")}</b> : mail ? <GmailIcon size={34} /> : <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke={ai ? "#fff" : bad ? "#e11d48" : isSel || isIf ? "#059669" : "#475569"} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={isSel ? I.check : n.icon} /></svg>}
                  {ports}
                </>
              );
              const tst = { width: 62, height: 62, borderRadius: 18, background: ai ? "#5b3df0" : bad ? "#fff1f2" : isSel ? "#ecfdf5" : "#fff", border: `1.5px solid ${isSel ? "#34d399" : bad ? "#fda4af" : ai ? "#5b3df0" : "#dfe3ec"}`, boxShadow: isSel ? "0 0 0 5px rgba(16,185,129,.18)" : st === "now" ? "0 0 0 6px rgba(91,61,240,.18)" : "0 6px 14px -10px rgba(15,23,42,.4)" };
              const tcl = `relative grid place-items-center outline-none transition ${st === "now" ? "fs-bump" : ""} ${act ? "cursor-pointer hover:-translate-y-0.5 hover:shadow-xl" : ""}`;
              return (
                <div key={n.key} className={`fs-pop2 absolute flex items-center text-center ${n.key === "rev" ? "flex-col-reverse" : "flex-col"}`} style={{ left: n.x - 54, top: n.key === "rev" ? n.y - 31 - 58 : n.y - 31, width: 108, height: n.key === "rev" ? 120 : undefined, opacity: st === "wait" ? 0.5 : 1, animationDelay: `${ni * 60}ms` }}>
                  {act ? <button type="button" onClick={act} aria-label={`${label}: ${sub}`} className={tcl} style={tst}>{tbody}</button> : <div role="img" aria-label={`${label}: ${sub}`} className={tcl} style={tst}>{tbody}</div>}
                  <span className={`${n.key === "rev" ? "order-last mb-0 block" : "mt-2 block"} text-[15.5px] font-extrabold leading-tight text-ink`}>{isIf ? "" : label}</span>
                  
                </div>
              );
            }
            const body = isIf ? (
              <>
                {ripple}
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={I.filter} /></svg>
                <b className="mt-0.5 text-[15px] font-extrabold leading-none text-ink">IF</b>
                <span className="mt-1 text-[11px] font-semibold text-ink/60">{n.sub}</span>
                {ports}
              </>
            ) : (
              <>
                {ripple}
                {ai && <span className="fs-ai absolute -right-2.5 -top-3 z-10 flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold text-white shadow"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={I.setup} /></svg>AI</span>}
                <span className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-xl" style={{ background: iconBg, border: iconBd }}>
                  {mail ? <GmailIcon size={30} /> : <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={solid ? "#fff" : T.fg} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={n.icon} /></svg>}
                </span>
                <span className="min-w-0 text-left">
                  <span className="block text-[14.5px] font-extrabold leading-tight text-ink">{label}</span>
                  <span className={`mt-0.5 block text-[11.5px] font-medium leading-snug ${bad ? "text-rose-600" : hr ? "text-amber-700" : "text-ink/55"}`} style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{sub}</span>
                </span>
                {ports}
              </>
            );
            const cls = `relative flex h-full w-full outline-none transition ${isIf ? "flex-col items-center justify-center text-center" : "items-center gap-2.5 px-3"} ${st === "now" ? "fs-bump" : ""} ${act ? "cursor-pointer hover:-translate-y-0.5 hover:shadow-xl" : ""}`;
            const sty = { background: "#fff", border: `2px solid ${isSel ? "#34d399" : bad ? "#fda4af" : T.bd}`, borderRadius: isIf ? 24 : 18, boxShadow: isSel ? "0 0 0 5px rgba(16,185,129,.2), 0 14px 28px -12px rgba(5,150,105,.6)" : st === "now" ? `0 0 0 7px ${T.bd}` : "0 10px 24px -14px rgba(15,23,42,.45)" };
            return (
              <div key={n.key} className="fs-pop2 absolute" style={{ left: n.x - z.w / 2, top: n.y - z.h / 2, width: z.w, height: z.h, opacity: st === "wait" ? 0.5 : 1, animationDelay: `${ni * 70}ms` }}>
                {act
                  ? <button type="button" onClick={act} aria-label={`${label}: ${sub}`} className={cls} style={sty}>{body}</button>
                  : <div role="img" aria-label={`${label}: ${sub}`} className={cls} style={sty}>{body}</div>}
              </div>
            );
          })}
          {TILE && !data.preview && byKey.report && (
            <button type="button" title="Add a round" aria-label="Add a round" onClick={() => setPop({ href: `${data.baseHref}/questions`, title: "Add a round" })} className="absolute z-10 grid h-[26px] w-[26px] place-items-center rounded-full border-2 border-violet-300 bg-white text-[18px] font-bold leading-none text-violet-500 transition hover:scale-110 hover:bg-violet-50" style={{ left: (byKey[spine.filter((n) => n.key.startsWith("if-")).pop()!.key].x + byKey.evalmerge.x) / 2 - 13, top: byKey.report.y - 13 }}>+</button>
          )}
          {op && (() => {
            const list = op.subs;
            const total = list.length * W + (list.length - 1) * G;
            const left = Math.min(Math.max(op.x - total / 2, 12), CW - total - 12);
            const y = op.up ? op.y + 150 : op.y + 150;
            const top = op.up ? MAINY + 160 : op.y + 130;
            const y1 = op.up ? op.y + HALF + 40 : op.y + 58;
            return (
              <>
                {!op.up && (
                  <svg width={CW} height={CH} className="pointer-events-none absolute inset-0" aria-hidden>
                    {list.map((sb, q) => {
                      const cx = left + q * (W + G) + W / 2, x1 = op.x + (q - (list.length - 1) / 2) * 16, m = (y1 + top) / 2;
                      return <g key={q}><path d={`M${x1} ${y1} C${x1} ${m}, ${cx} ${m}, ${cx} ${top - 2}`} fill="none" stroke={sb.mail ? "#6d4ff0" : "#8e93a3"} strokeWidth="1.6" strokeLinecap="round" strokeDasharray="4 4" /><rect x={x1 - 4} y={y1 - 4} width="8" height="8" rx="1" fill="#4b5060" transform={`rotate(45 ${x1} ${y1})`} /></g>;
                    })}
                  </svg>
                )}
                {list.map((sb, q) => {
                  const inner = (
                    <>
                      <span className="grid h-[68px] w-[68px] place-items-center rounded-full transition group-hover:ring-4 group-hover:ring-brand-100" style={{ background: sb.mail ? "#ede8ff" : "#f1f0f5", color: sb.mail ? "#5b3df0" : "#4f46e5" }}><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={sb.icon} /></svg></span>
                      <span className="mt-2.5 block text-[14px] font-bold leading-tight text-ink">{sb.label}{sb.href && <span aria-hidden className="ml-1 text-brand-600">↗</span>}</span>
                      <span className="mt-0.5 block text-[12.5px] font-medium leading-snug text-ink/55">{sb.value}</span>
                    </>
                  );
                  const st = { left: left + q * (W + G), top: op.up ? top : top, width: W };
                  const cls = "group absolute flex flex-col items-center text-center";
                  return sb.href ? <button key={q} type="button" onClick={() => setPop({ href: sb.steps ? sb.steps[0].href : sb.href!, title: op.label, only: sb.steps ? sb.steps[0].only : sb.only, steps: sb.steps, i: 0 })} className={`${cls} cursor-pointer outline-none`} style={st}>{inner}</button> : <div key={q} className={cls} style={st}>{inner}</div>;
                })}
              </>
            );
          })()}
        </div></div>
      </div>}

      {pop && (
        <div className="fs-bd fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4" onClick={closePop}>
          <div role="dialog" aria-modal="true" aria-label={pop.title} className="fs-modal flex h-[86vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="border-b border-brand-100 px-7 pt-5">
              <div className="flex items-center justify-between">
                <span className="text-xl font-extrabold">{pop.title}</span>
                <button type="button" onClick={closePop} className="rounded-full border border-brand-100 px-3.5 py-1.5 text-sm font-semibold text-ink/70 hover:bg-brand-50">Close ✕</button>
              </div>
              {(pop.steps?.length ?? 0) > 1 && (
                <div className="mt-3 flex gap-1">
                  {pop.steps!.map((t, q) => <span key={t.label} className={`rounded-t-xl px-4 py-2 text-sm font-bold ${q === (pop.i ?? 0) ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-700/70"}`}>{q + 1}. {t.label}</span>)}
                </div>
              )}
            </div>
            <iframe ref={frameRef} src={pop.href} title={pop.title} onLoad={onFrame} className="h-full w-full flex-1 border-0" />
            {pop.steps && (
              <div className="flex items-center justify-between border-t border-brand-100 bg-white px-7 py-4">
                {(pop.i ?? 0) > 0 ? <button type="button" onClick={() => goStep((pop.i ?? 0) - 1)} className="rounded-full border border-brand-200 px-5 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">← Back</button> : <span />}
                <button type="button" disabled={stepBusy} onClick={stepNext} className="rounded-full bg-brand-600 px-6 py-2 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60">{stepBusy ? "Saving…" : (pop.i ?? 0) >= pop.steps.length - 1 ? "Save" : "Save and Next →"}</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
