import { PopLink } from "./PopLink";
import type { StoryData } from "./FlowStory";

// Big-card view of the process. The AI screening card has three exits: a high score goes to Round 1,
// a middle score goes to HR Manual Review, a low score goes to Rejected. Every round has Pass and Fail.
type Tone = "trigger" | "ai" | "action" | "end" | "bad" | "hr";
const ICON = {
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  ai: "M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z",
  video: "M3 6h12v12H3zM15 10l6-3v10l-6-3",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
  check: "M5 13l4 4L19 7",
  mailx: "M3 5h18v10M3 5v14h11M3 5l9 7 9-7M17 17l4 4M21 17l-4 4",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  form: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6",
  users: "M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-2a4 4 0 0 0-3-3.9M16 2.1a4 4 0 0 1 0 7.8",
};
const TONE: Record<Tone, { bd: string; bg: string; fg: string }> = {
  trigger: { bd: "#fb923c", bg: "#fff7ed", fg: "#f97316" },
  ai: { bd: "#8b5cf6", bg: "#faf5ff", fg: "#7c3aed" },
  action: { bd: "#3b82f6", bg: "#eff6ff", fg: "#2563eb" },
  end: { bd: "#34d399", bg: "#ecfdf5", fg: "#10b981" },
  bad: { bd: "#f87171", bg: "#fef2f2", fg: "#ef4444" },
  hr: { bd: "#cbd5e1", bg: "#ffffff", fg: "#64748b" },
};
type Card = { tone: Tone; tag?: string; title: string; sub: string; href?: string; tabs?: { label: string; href: string; only?: string; round?: string; jump?: "settings" | "questions" }[]; icon: string; x: number; y: number; w: number; h: number };

// a polyline with softly rounded corners, like the lines of the n8n canvas
function rounded(P: [number, number][], r: number) {
  let d = `M${P[0][0]} ${P[0][1]}`;
  for (let i = 1; i < P.length - 1; i++) {
    const [px, py] = P[i - 1], [cx, cy] = P[i], [nx, ny] = P[i + 1];
    const l1 = Math.hypot(cx - px, cy - py) || 1, l2 = Math.hypot(nx - cx, ny - cy) || 1, rr = Math.min(r, l1 / 2, l2 / 2);
    d += ` L${cx + ((px - cx) / l1) * rr} ${cy + ((py - cy) / l1) * rr} Q${cx} ${cy} ${cx + ((nx - cx) / l2) * rr} ${cy + ((ny - cy) / l2) * rr}`;
  }
  return d + ` L${P[P.length - 1][0]} ${P[P.length - 1][1]}`;
}

export function SimpleFlow({ data }: { data: StoryData }) {
  const how = (m: string) => (m === "phone" ? "Phone call" : m === "video" ? "Video" : m === "form" ? "Survey form" : "AI chat");
  const iconOf = (m: string) => (m === "phone" ? ICON.phone : m === "form" ? ICON.form : ICON.video); // the card icon follows how the round is held
  const CW = 200, CH = 120, PAD = 16, TOP = 104, H = 606;
  // every round HR keeps shows up on its own: Round 1, Round 2 (only if it is switched on), then any rounds HR adds
  const rounds = [
    { num: 1, title: "Round 1: Skill Showcase", sub: `${how(data.r1.mode)} · ${data.r1.minutes} min`, pass: data.r1.pass, icon: iconOf(data.r1.mode), extra: false },
    ...(data.r2.on ? [{ num: 2, title: "Round 2: Discovery Call", sub: `${how(data.r2.mode)} · ${data.r2.minutes} min`, pass: data.r2.pass, icon: iconOf(data.r2.mode), extra: false }] : []),
    ...data.extra.map((e, i) => ({ num: (data.r2.on ? 3 : 2) + i, title: `Round ${(data.r2.on ? 3 : 2) + i}: ${e.name}`, sub: `${how(e.mode)} · ${e.minutes} min`, pass: e.pass, icon: iconOf(e.mode), extra: true })),
  ];
  const qh = `${data.baseHref}/questions`, appX = PAD + CW + 66, aiX = appX + CW + 66, r1X = aiX + CW + 320, step = CW + 112;
  const cards: Card[] = [
    { tone: "hr", tag: "SETUP", title: "HR Setup", sub: "Role, skills and the JD", href: data.baseHref, tabs: [{ label: "JD builder", href: `${data.baseHref}/builder` }, { label: "Review JD", href: data.baseHref }], icon: ICON.users, x: PAD, y: TOP, w: CW, h: CH },
    { tone: "trigger", tag: "START", title: "Application Received", sub: "Candidate applies, uploads a CV", href: `/apply?role=${data.baseHref.split("/").pop()}`, icon: ICON.bolt, x: appX, y: TOP, w: CW, h: CH },
    { tone: "ai", tag: "AI STEP", title: "AI CV Screening", sub: "Reads the CV and scores it out of 10", href: `${data.settingsHref}#s-CV`, tabs: [{ label: "Settings", href: `${data.settingsHref}#s-CV`, only: "apply" }], icon: ICON.ai, x: aiX, y: TOP, w: CW, h: CH }];
  rounds.forEach((r, i) => cards.push({ tone: "action", tag: `ROUND ${r.num}`, title: r.title, sub: r.sub, href: qh, tabs: r.extra ? [{ label: "Settings", href: qh, round: String(r.num), jump: "settings" }, { label: "Questions", href: qh, round: String(r.num), jump: "questions" }] : [{ label: "Settings", href: `${data.settingsHref}#s-R${r.num}`, only: `R${r.num}` }, { label: "Questions", href: qh, round: String(r.num) }], icon: r.icon, x: r1X + i * step, y: TOP, w: CW, h: CH }));
  const endX = r1X + rounds.length * step;
  cards.push({ tone: "end", tag: "END", title: "HR Report", sub: "Scores, answers, recording", href: data.dashboardHref, icon: ICON.chart, x: endX, y: TOP, w: CW, h: CH });
  const W = endX + CW + PAD;
  const rvW = 200, rvX = aiX + CW + 46, rvY = TOP + 150, rvH = 112;
  cards.push({ tone: "hr", title: "HR Manual Review", sub: "HR reads the CV and decides", href: data.settingsHref, icon: ICON.users, x: rvX, y: rvY, w: rvW, h: rvH });
  const rjW = 240, rjH = 116, rjY = 480, rjX = rvX + rvW - 40;
  cards.push({ tone: "bad", title: "Rejected & Notify", sub: "Rejection mail is sent", icon: ICON.mailx, x: rjX, y: rjY, w: rjW, h: rjH });

  const aiR = aiX + CW, y1 = TOP + 30, y2 = TOP + CH / 2, y3 = TOP + CH - 30, rvC = rvX + rvW / 2;
  const L: { d: string; bad?: boolean; k: string }[] = [];
  L.push({ k: "h-a", d: `M${PAD + CW} ${y2} L${appX - 4} ${y2}` }, { k: "s-ai", d: `M${appX + CW} ${y2} L${aiX - 4} ${y2}` });
  L.push({ k: "ai-r1", d: `M${aiR} ${y1} L${r1X - 4} ${y1}` });
  L.push({ k: "ai-rv", d: `M${aiR} ${y2} L${rvC} ${y2} L${rvC} ${rvY - 4}` });
  L.push({ k: "ai-rj", bad: true, d: `M${aiR} ${y3} L${aiR + 18} ${y3} L${aiR + 18} ${rjY + rjH / 2} L${rjX - 4} ${rjY + rjH / 2}` });
  L.push({ k: "rv-ok", d: `M${rvX + rvW} ${rvY + 30} L${rvX + rvW + 60} ${rvY + 30} L${rvX + rvW + 60} ${y2} L${r1X - 4} ${y2}` });
  L.push({ k: "rv-no", bad: true, d: `M${rvX + rvW} ${rvY + 70} L${rvX + rvW + 34} ${rvY + 70} L${rvX + rvW + 34} ${rjY - 4}` });
  const pass = TOP + 40, fail = TOP + 82;
  rounds.forEach((_, i) => {
    const xr = r1X + i * step + CW, last = i === rounds.length - 1, nxt = last ? endX : r1X + (i + 1) * step;
    L.push({ k: `pass${i}`, d: `M${xr} ${pass} L${nxt - 4} ${pass}` });
    if (last) L.push({ k: `fail${i}`, bad: true, d: `M${xr} ${fail} L${xr + 30} ${fail} L${xr + 30} ${rjY + rjH / 2} L${rjX + rjW + 4} ${rjY + rjH / 2}` });
    else { const tx = rjX + 112 + (rounds.length > 2 ? (i * 90) / (rounds.length - 2) : 0), bus = rjY - 56 + i * 14; L.push({ k: `fail${i}`, bad: true, d: `M${xr} ${fail} L${xr + 30} ${fail} L${xr + 30} ${bus} L${tx} ${bus} L${tx} ${rjY - 4}` }); }
  });

  const px = (v: number) => `${(v / W) * 100}%`, py = (v: number) => `${(v / H) * 100}%`, fs = (v: number) => `${(v / W) * 100}cqw`;
  const Pill = ({ x, y, t, c, w }: { x: number; y: number; t: string; c: "ok" | "no" | "mid"; w?: boolean }) => (
    <span className={`absolute -translate-y-1/2 rounded-md border font-bold ${c === "ok" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : c === "no" ? "border-rose-300 bg-rose-50 text-rose-600" : "border-slate-300 bg-slate-50 text-slate-600"} ${w ? "" : "whitespace-nowrap"}`} style={{ left: px(x), top: py(y), fontSize: fs(13.5), padding: `${fs(2)} ${fs(7)}` }}>{t}</span>
  );
  const dur = (d: number) => (d < 1 ? `${Math.round(d * 24)} hour${Math.round(d * 24) === 1 ? "" : "s"}` : `${d} day${d === 1 ? "" : "s"}`);
  const delayText = (days: number) => (days > 0 ? `after ${dur(days)}` : "right away");
  // when the invite mail for the next round goes out, straight from the settings
  const mailAfter = (i: number) => {
    if (i === 0) return data.r1.next === "hr_approves" ? "after HR OK" : delayText(data.r1.nextDelay);
    const e = data.extra[i - (data.r2.on ? 1 : 0)];
    return delayText(e?.inviteDays ?? 0);
  };
  const Chip = ({ cx, y, top, bottom }: { cx: number; y: number; top: string; bottom?: string }) => (
    <span className="absolute -translate-x-1/2 -translate-y-1/2 rounded-md border border-violet-200 bg-violet-50 text-center font-semibold leading-tight text-violet-700" style={{ left: px(cx), top: py(y), fontSize: fs(bottom ? 11 : 12), padding: `${fs(2)} ${fs(3)}`, whiteSpace: "nowrap", width: bottom ? px(108) : undefined }}>
      ✉ {top}{bottom ? <><br />{bottom}</> : null}
    </span>
  );
  return (
    <div className="mx-auto p-1 sm:p-2" style={{ maxWidth: `min(1600px, calc((100vh - 230px) * ${(W / H).toFixed(3)}))` }}> {/* the whole flow fits one screen, no scrolling */}
      <div className="relative w-full" style={{ containerType: "inline-size", aspectRatio: `${W} / ${H}` }}>
        <style>{`@keyframes sf-dash{to{stroke-dashoffset:-40}}.sf-flow{animation:sf-dash 1.2s linear infinite}@media (prefers-reduced-motion:reduce){.sf-flow{animation:none}.sf-dot{display:none}}`}</style>
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden>
          <defs>
            <marker id="sf-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1L9 5L1 9z" fill="#64748b" /></marker>
            <marker id="sf-bad" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1L9 5L1 9z" fill="#f87171" /></marker>
          </defs>
          {L.map((l, i) => { const pts = (l.d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number); const P: [number, number][] = []; for (let i = 0; i < pts.length; i += 2) P.push([pts[i], pts[i + 1]]); const d = rounded(P, 12); return <g key={l.k}><path d={d} fill="none" stroke="#94a3b8" strokeWidth={2.2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" markerEnd="url(#sf-ok)" /><path d={d} className="sf-flow" fill="none" stroke={l.bad ? "#fb7185" : "#8b5cf6"} strokeWidth={2.6} strokeLinecap="round" strokeDasharray="5 15" vectorEffect="non-scaling-stroke" /><circle className="sf-dot" r={5} fill={l.bad ? "#e11d48" : "#6d4ff0"} style={{ filter: `drop-shadow(0 0 5px ${l.bad ? "#fb7185" : "#8b5cf6"})` }}><animateMotion dur="2.8s" begin={`-${(i % 6) * 0.45}s`} repeatCount="indefinite" path={d} /></circle></g>; })}
          {L.map((l) => { const m = l.d.match(/^M(-?[\d.]+) (-?[\d.]+)/); return m ? <circle key={`d-${l.k}`} cx={Number(m[1])} cy={Number(m[2])} r={5} fill="#94a3b8" /> : null; })}
        </svg>
        {cards.map((c) => {
          const t = TONE[c.tone];
          return (
            <div key={c.title}>
              {c.tag && <span className="absolute rounded-md font-extrabold tracking-wide text-white" style={{ left: px(c.x), top: py(c.y - 34), background: t.fg, fontSize: fs(13), padding: `${fs(3)} ${fs(10)}` }}>{c.tag}</span>}
              {c.href ? (
                <PopLink href={c.href} tabs={c.tabs} title={c.title} className="absolute flex flex-col items-center justify-center text-center transition hover:-translate-y-0.5 hover:shadow-xl" style={{ left: px(c.x), top: py(c.y), width: px(c.w), height: py(c.h), border: `3px solid ${t.bd}`, background: t.bg, borderRadius: fs(18), padding: `0 ${fs(10)}` }}>
                <svg viewBox="0 0 24 24" fill="none" stroke={t.fg} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ width: fs(40), height: fs(40) }} aria-hidden><path d={c.icon} /></svg>
                <b className="leading-tight text-slate-900" style={{ fontSize: fs(18), marginTop: fs(6) }}>{c.title}</b>
                <span className="leading-snug text-slate-500" style={{ fontSize: fs(13.5), marginTop: fs(3) }}>{c.sub}</span>
              </PopLink>
              ) : (
                <div className="absolute flex flex-col items-center justify-center text-center" style={{ left: px(c.x), top: py(c.y), width: px(c.w), height: py(c.h), border: `3px solid ${t.bd}`, background: t.bg, borderRadius: fs(18), padding: `0 ${fs(10)}` }}>
                <svg viewBox="0 0 24 24" fill="none" stroke={t.fg} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ width: fs(40), height: fs(40) }} aria-hidden><path d={c.icon} /></svg>
                <b className="leading-tight text-slate-900" style={{ fontSize: fs(18), marginTop: fs(6) }}>{c.title}</b>
                <span className="leading-snug text-slate-500" style={{ fontSize: fs(13.5), marginTop: fs(3) }}>{c.sub}</span>
              </div>
              )}
            </div>
          );
        })}
        {!data.preview && (
          <>
            <div className="pointer-events-none absolute border-l-2 border-dashed border-violet-300" style={{ left: px(r1X + (rounds.length - 1) * step + CW / 2), top: py(TOP + CH), height: py(rounds.length === 1 ? 58 : 18) }} />
            <PopLink href={qh} title={`Add Round ${rounds.length + 1}`} className="absolute grid place-items-center rounded-full border-2 border-violet-300 bg-white font-bold leading-none text-violet-600 shadow-sm transition hover:scale-110 hover:bg-violet-50" style={{ left: px(r1X + (rounds.length - 1) * step + CW / 2 - 16), top: py(TOP + CH + (rounds.length === 1 ? 58 : 18)), width: px(32), height: py(32), fontSize: fs(22) }}>+</PopLink>
            <span className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap font-semibold text-violet-600" style={{ left: px(r1X + (rounds.length - 1) * step + CW / 2), top: py(TOP + CH + (rounds.length === 1 ? 58 : 18) + 36), fontSize: fs(12.5) }}>Add more rounds</span>
          </>
        )}
        <span className="absolute -translate-x-1/2 rounded-md border border-violet-200 bg-violet-50 text-center font-semibold leading-tight text-violet-700" style={{ left: px(r1X + CW / 2), top: py(TOP + CH + 10), width: px(CW), fontSize: fs(12), padding: `${fs(3)} ${fs(6)}` }}>✉ Candidate books {data.r1.book > 0 ? `within ${dur(data.r1.book)}` : "any time"},<br />the mail goes for that day</span>
        <Chip cx={aiR + 190} y={y1} top={`Invite mail ${delayText(0)}`} />
        <Pill x={aiR + 8} y={y1} t={`Score ${data.cutoff}+`} c="ok" />
        <Pill x={aiR + 8} y={y2 + 0} t={`Score ${data.reviewFrom}–${data.cutoff}: HR decides`} c="mid" />
        <Pill x={aiR + 26} y={y3} t={`Score under ${data.reviewFrom}`} c="no" />
        <Pill x={rvX + rvW + 8} y={rvY + 30} t="Approve" c="ok" />
        <Pill x={rvX + rvW + 8} y={rvY + 70} t="Reject" c="no" />
        {rounds.map((_, i) => (
          <div key={i}>
            {i < rounds.length - 1 ? <Chip cx={r1X + i * step + CW + 56} y={TOP + 8} top={mailAfter(i)} /> : data.r2.on && data.r2.result > 0 ? <Chip cx={r1X + i * step + CW + 56} y={TOP + 8} top="Result + report" bottom={delayText(data.r2.result)} /> : null}
            <Pill x={r1X + i * step + CW + 8} y={pass} t={`Pass ${rounds[i].pass}+`} c="ok" />
            <Pill x={r1X + i * step + CW + 8} y={fail} t={`Below ${rounds[i].pass}`} c="no" />
          </div>
        ))}
      </div>
    </div>
  );
}
