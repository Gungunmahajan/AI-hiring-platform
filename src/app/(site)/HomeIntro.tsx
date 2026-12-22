import Link from "next/link";
import { AutoScroll } from "./AutoScroll";
import { Reveal, WordSwap } from "./Motion";
import { PinnedShowcase } from "./Showcase";

// One full-screen slide: fills the window below the header, content centred. AutoScroll walks through them.
function Slide({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section data-slide className={`slide-anim flex min-h-[calc(100svh-4.5rem)] scroll-mt-[4.5rem] snap-start flex-col justify-center py-16 ${className}`}>{children}</section>;
}

const INDUSTRIES = [
  { t: "Technology", r: ["Software", "Data", "DevOps"], c: "from-violet-500 to-fuchsia-500", i: "M8 9l-4 3 4 3M16 9l4 3-4 3M13.5 6l-3 12" },
  { t: "Management", r: ["Product", "Operations", "Projects"], c: "from-sky-500 to-indigo-500", i: "M3 8h18v11a1 1 0 01-1 1H4a1 1 0 01-1-1V8zM8 8V6a2 2 0 012-2h4a2 2 0 012 2v2M3 13h18" },
  { t: "Finance", r: ["Accounting", "Analysis", "Audit"], c: "from-emerald-500 to-teal-500", i: "M12 3v18M16 7.5c0-1.4-1.8-2.5-4-2.5s-4 1.1-4 2.5S9.8 10 12 10s4 1.1 4 2.5-1.8 2.5-4 2.5-4-1.1-4-2.5" },
  { t: "Healthcare", r: ["Clinical", "Nursing", "Lab"], c: "from-rose-500 to-pink-500", i: "M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" },
  { t: "Engineering", r: ["Mechanical", "Civil", "Electrical"], c: "from-amber-500 to-orange-500", i: "M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-1-3-2 .5a7 7 0 00-1.5-1L16 5l-3-1-1 2a7 7 0 00-2 0L9 4 6 5l.5 2.5a7 7 0 00-1.5 1L3 8l-1 3 2 1a7 7 0 000 2l-2 1 1 3 2-.5a7 7 0 001.5 1L9 20l3 1 1-2a7 7 0 002 0l1 2 3-1-.5-2.5a7 7 0 001.5-1l2 .5 1-3-2-1z" },
  { t: "Sales & Marketing", r: ["Sales", "Digital", "Brand"], c: "from-fuchsia-500 to-purple-500", i: "M3 17l6-6 4 4 8-8M15 7h6v6" },
  { t: "Design & Creative", r: ["UI / UX", "Graphic", "Content"], c: "from-cyan-500 to-sky-500", i: "M12 3a9 9 0 100 18c1.7 0 2-1 1.5-2-.6-1.2.2-2.5 1.6-2.5H17a4 4 0 004-4c0-5-4-9.5-9-9.5zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01" },
  { t: "Freshers & Interns", r: ["Trainee", "Internship", "Entry level"], c: "from-lime-500 to-emerald-500", i: "M12 4L2 9l10 5 10-5-10-5zM6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5" },
];
const FOR_YOU = ["Interview from home, at a time that suits you", "Same fair, structured questions for every candidate", "Practice-like, low-pressure voice conversation", "Your resume is kept for future openings"];
const FOR_TEAMS = ["Screen resumes against the job description automatically", "Structured, consistent interviews for every role", "Scored reports on skills, role fit and integrity", "Save recruiter hours, from first screen to shortlist"];

// Who it is for: every industry, for candidates now and hiring teams later.
function Industries() {
  return (
    <Slide className="mt-16">
      <Reveal>
        <p className="text-center text-xs font-bold uppercase tracking-[0.18em] text-brand-600">Every industry</p>
        <h2 className="mx-auto mt-3 max-w-3xl text-balance text-center text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">One platform for <span className="shine-text">every kind of role</span></h2>
        <p className="mx-auto mt-4 max-w-xl text-center text-base text-slate-600">From software to healthcare, freshers to experienced, the interview adapts to the job description of the role you choose.</p>
      </Reveal>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {INDUSTRIES.map((x, n) => (
          <Reveal key={x.t} delay={n * 60}>
            <div className="group h-full rounded-2xl border border-slate-200 bg-white/90 p-5 transition duration-300 hover:-translate-y-1.5 hover:border-brand-200 hover:shadow-xl hover:shadow-brand-500/10">
              <span className={`grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br ${x.c} text-white shadow-md transition group-hover:rotate-3 group-hover:scale-110`}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={x.i} /></svg>
              </span>
              <p className="mt-3 font-bold text-slate-900">{x.t}</p>
              <p className="mt-1 text-xs text-slate-500">{x.r.join(" · ")}</p>
            </div>
          </Reveal>
        ))}
      </div>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {[["For candidates", "Useful today and for your future applications", FOR_YOU, "from-violet-500 to-fuchsia-500"], ["For hiring teams", "Faster, fairer hiring at any scale", FOR_TEAMS, "from-emerald-500 to-teal-500"]].map(([t, sub, items, c]) => (
          <Reveal key={t as string}>
            <div className="h-full rounded-2xl border border-slate-200 bg-white/90 p-6">
              <p className={`inline-block bg-gradient-to-r ${c} bg-clip-text text-lg font-extrabold text-transparent`}>{t as string}</p>
              <p className="text-sm text-slate-500">{sub as string}</p>
              <ul className="mt-4 space-y-2.5">
                {(items as string[]).map((it) => (
                  <li key={it} className="flex gap-2.5 text-sm text-slate-700">
                    <span className="mt-[0.5rem] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />{it}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        ))}
      </div>
    </Slide>
  );
}

function ApplyButton({ children }: { children: React.ReactNode }) {
  return (
    <Link href="/apply" className="btn-sheen group inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-brand-600 to-fuchsia-500 px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-brand-600/30 transition hover:-translate-y-0.5 hover:shadow-xl">
      {children}
      <svg className="transition-transform group-hover:translate-x-1" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
    </Link>
  );
}

const ROUNDS = [
  { n: "First round", name: "Skill Showcase", i: "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM19 11a7 7 0 01-14 0M12 18v3", tag: "AI interview · about 30 min", d: "Show what you know. The AI interviewer asks you questions from the job description and listens to your spoken answers.", c: "from-violet-500 to-fuchsia-500", pts: ["Skills match", "Technical match", "Role & responsibility match"] },
  { n: "Second round", name: "Discovery Call", i: "M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12zM9 11h.01M12 11h.01M15 11h.01", tag: "AI conversation · about 25 min", d: "A relaxed conversation to get to know you: your background, how you like to work and what you are looking for.", c: "from-emerald-500 to-teal-500", pts: ["Background", "Location & availability", "Cultural fit", "Problem solving"] },
];

// A friendly, smiling student (head and shoulders) drawn in SVG.
function Student({ skin, hair, shirt, long = false, delay = 0 }: { skin: string; hair: string; shirt: string; long?: boolean; delay?: number }) {
  return (
    <svg viewBox="0 0 100 110" className="h-24 w-24 drop-shadow-md sm:h-28 sm:w-28" style={{ animation: `float-y 4.5s ease-in-out ${delay}s infinite` }} aria-hidden>
      {long && <path d="M22 52c-4 24 4 40 28 40s32-16 28-40z" fill={hair} />}
      <path d="M12 110c2-24 18-34 38-34s36 10 38 34z" fill={shirt} />
      <rect x="42" y="62" width="16" height="16" rx="6" fill={skin} />
      <circle cx="50" cy="44" r="25" fill={skin} />
      <path d="M25 44c-2-20 12-30 26-30s27 10 24 30c-5-9-12-14-24-14s-20 5-26 14z" fill={hair} />
      <path d="M39 44q4-5 8 0M55 44q4-5 8 0" stroke="#3b2a20" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <path d="M38 54q12 13 24 0z" fill="#7f1d1d" /><path d="M41 54h18q-9 6-18 0z" fill="#fff" />
      <circle cx="35" cy="52" r="4" fill="#fb7185" opacity=".35" /><circle cx="65" cy="52" r="4" fill="#fb7185" opacity=".35" />
    </svg>
  );
}
function Bubble({ children, tone, delay = 0 }: { children: React.ReactNode; tone: string; delay?: number }) {
  return <span className={`inline-block rounded-2xl rounded-bl-sm px-3.5 py-1.5 text-xs font-bold shadow-lg ${tone}`} style={{ animation: `pop-bubble 3.2s ease-in-out ${delay}s infinite` }}>{children}</span>;
}

// The two interview rounds, as the candidate will see them. Happy students on both sides; the cards fly in as you scroll.
function Rounds() {
  return (
    <Slide className="mt-24">
      <div className="grid items-center gap-6 lg:grid-cols-[auto_1fr_auto]">
        <div className="hidden flex-col items-center lg:flex">
          <Bubble tone="bg-emerald-500 text-white">Interview done!</Bubble>
          <div className="-mt-1 flex"><Student skin="#f1c9a5" hair="#2b1d16" shirt="#7c3aed" delay={0} /><span className="-ml-4 mt-6"><Student skin="#c68b64" hair="#1a1a1a" shirt="#0ea5e9" long delay={0.8} /></span></div>
        </div>
        <Reveal>
          <p className="text-center text-xs font-bold uppercase tracking-[0.18em] text-brand-600">The interview</p>
          <h2 className="mx-auto mt-3 max-w-2xl text-balance text-center text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">Two friendly rounds. One step closer to <span className="shine-text">getting hired.</span></h2>
          <p className="mx-auto mt-4 max-w-lg text-center text-base text-slate-600">No trick questions, no pressure. Just talk about what you know and do your best. We take care of the rest.</p>
        </Reveal>
        <div className="hidden flex-col items-center lg:flex">
          <Bubble tone="bg-gradient-to-r from-brand-600 to-fuchsia-500 text-white" delay={0.5}>You&apos;re hired!</Bubble>
          <div className="-mt-1 flex"><span className="mt-6"><Student skin="#e8b890" hair="#5b3a29" shirt="#f59e0b" long delay={0.4} /></span><span className="-ml-4"><Student skin="#8d5a3b" hair="#111827" shirt="#10b981" delay={1.2} /></span></div>
        </div>
      </div>

      <div className="relative mt-10 grid gap-5 md:grid-cols-2">
        <span aria-hidden className="absolute left-1/2 top-1/2 z-10 hidden h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white text-slate-400 shadow md:grid">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </span>
        {ROUNDS.map((r, i) => (
          <div key={r.name} className={i === 0 ? "scroll-left" : "scroll-right"}>
            <div className="group h-full rounded-3xl border border-slate-200 bg-white/90 p-6 transition duration-300 hover:-translate-y-1.5 hover:border-brand-200 hover:shadow-2xl hover:shadow-brand-500/10 sm:p-7">
              <div className="flex items-center gap-3">
                <span className={`grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br ${r.c} text-white shadow-lg transition group-hover:rotate-3 group-hover:scale-105`}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={r.i} /></svg></span>
                <div><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">{r.n}</p><p className="text-xl font-extrabold text-slate-900">{r.name}</p></div>
              </div>
              <p className="mt-4 inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{r.tag}</p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">{r.d}</p>
              <ul className="mt-4 flex flex-wrap gap-2">{r.pts.map((p) => <li key={p} className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600">{p}</li>)}</ul>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8 flex flex-col items-center gap-4 lg:hidden">
        <div className="flex"><Student skin="#f1c9a5" hair="#2b1d16" shirt="#7c3aed" /><span className="-ml-4"><Student skin="#c68b64" hair="#1a1a1a" shirt="#0ea5e9" long delay={0.8} /></span><span className="-ml-4"><Student skin="#8d5a3b" hair="#111827" shirt="#10b981" delay={1.2} /></span></div>
      </div>
      <Reveal>
        <p className="mx-auto mt-8 max-w-xl text-center text-sm font-semibold text-slate-700">Clear both rounds and our hiring team reaches out to you with the next steps.</p>
      </Reveal>
    </Slide>
  );
}

const ico = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const FEATURES = [
  { t: "Talk, don't type", d: "An AI interviewer asks you questions out loud and listens to your spoken answers, like a real interview.", c: "from-violet-500 to-fuchsia-500", i: "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM19 11a7 7 0 01-14 0M12 18v3" },
  { t: "Two focused rounds", d: "A Skill Showcase on the skills of your role, then a Discovery Call on your background, motivation and fit.", c: "from-sky-500 to-indigo-500", i: "M4 6h16M4 12h10M4 18h6" },
  { t: "Fair and secure", d: "Camera, microphone and screen checks keep every interview honest for everyone.", c: "from-emerald-500 to-teal-500", i: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4" },
  { t: "Pick your own time", d: "Shortlisted? Choose a slot that suits you and get the joining link and calendar invite by email.", c: "from-amber-500 to-orange-500", i: "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z" },
];

// What the site is: an AI interview platform. A short animated intro (live-interview mock-up), the four things it does,
// and the five steps from picking a role to the result.
export function HomeIntro() {
  return (
    <>
      <Slide><div className="grid items-center gap-10 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <div>
          <Reveal>
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-100 bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-brand-700 shadow-sm">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span>
              Interviews with an AI interviewer
            </span>
          </Reveal>
          <Reveal delay={80}>
            <h1 className="mt-5 text-4xl font-bold leading-[1.08] tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
              Your interview,<br />
              <span className="shine-text">on your time.</span>
            </h1>
          </Reveal>
          <Reveal delay={160}>
            <p className="mt-4 text-lg font-semibold text-slate-700">
              Take your <span className="text-brand-600"><WordSwap words={["Skill Showcase", "Discovery Call", "voice interview", "AI interview"]} /></span>
            </p>
            <p className="mt-3 max-w-lg text-base leading-relaxed text-slate-600">
              This is an AI interview platform. Choose the role you are applying for, upload your resume and, if your profile fits, an AI interviewer will talk to you, ask role-specific questions and listen to your answers. No waiting for a call, no scheduling back and forth.
            </p>
          </Reveal>
          <Reveal delay={240}>
            <div className="mt-7"><ApplyButton>Apply now</ApplyButton></div>
          </Reveal>
        </div>

        {/* a live interview, drawn: interviewer tile with a speaking indicator, a caption and the candidate's tile */}
        <Reveal delay={200}>
          <div className="relative mx-auto w-full max-w-md" style={{ animation: "float 7s ease-in-out infinite" }}>
            <div className="absolute -inset-6 -z-10 rounded-[3rem] bg-gradient-to-br from-brand-200/60 via-fuchsia-200/40 to-sky-200/50 blur-2xl" />
            <div className="overflow-hidden rounded-[1.75rem] border border-white bg-white shadow-[0_40px_90px_-40px_rgba(76,29,149,0.55)]">
              <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-500">
                <span className="h-2 w-2 rounded-full bg-red-500" /> Live AI interview
                <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-0.5 tabular-nums">Skill Showcase</span>
              </div>
              <div className="relative aspect-[4/3] bg-slate-700">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/hr-interviewer.webp" alt="AI interviewer" className="h-full w-full object-cover object-[50%_18%]" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/60 to-transparent px-4 pb-3 pt-12 text-white">
                  <div><p className="text-sm font-bold">Neha</p><p className="text-xs text-white/80">AI Interviewer</p></div>
                  <span className="inline-flex h-5 items-end gap-0.5" aria-hidden>{[0, 0.15, 0.3, 0.1, 0.25].map((d) => <i key={d} className="listen-bar bg-white" style={{ animationDelay: `${d}s` }} />)}</span>
                </div>
                <div className="absolute right-3 top-3 grid h-16 w-24 place-items-center rounded-xl border-2 border-white/80 bg-slate-800 text-[10px] font-semibold text-white/80 shadow-lg">You</div>
              </div>
              <div className="space-y-2 p-4 text-left">
                <p className="rounded-2xl rounded-tl-sm bg-brand-50 px-3.5 py-2.5 text-sm text-slate-700">Tell me about a project where you solved a hard problem. What was your role?</p>
                <p className="ml-8 flex items-center gap-2 rounded-2xl rounded-tr-sm bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
                  <span className="inline-flex gap-1" aria-hidden>{[0, 0.2, 0.4].map((d) => <i key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500" style={{ animationDelay: `${d}s` }} />)}</span>
                  You are answering by voice…
                </p>
              </div>
            </div>
          </div>
        </Reveal>
      </div></Slide>

      <PinnedShowcase
        head={
          <Reveal>
          <p className="text-center text-xs font-bold uppercase tracking-[0.18em] text-brand-600">How it works</p>
          <h2 className="mx-auto mt-3 max-w-2xl text-balance text-center text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">Five simple steps to your <span className="shine-text">AI interview</span></h2>
          <p className="mx-auto mt-4 max-w-lg text-center text-base text-slate-600">No calls, no waiting. Pick a role, upload your resume and talk to the interviewer when it suits you.</p>
        </Reveal>
        }
      />

      <Rounds />

      <Industries />

      <Slide>
        <Reveal>
          <p className="text-center text-xs font-bold uppercase tracking-[0.18em] text-brand-600">What you can expect</p>
          <h2 className="mx-auto mt-3 max-w-2xl text-balance text-center text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">Built to be <span className="shine-text">fair</span>, simple and modern</h2>
          <p className="mx-auto mt-4 max-w-lg text-center text-base text-slate-600">Everything you need to feel comfortable before, during and after your interview.</p>
        </Reveal>
        <div className="group relative mt-10 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
          <div className="flex w-max gap-4 group-hover:[animation-play-state:paused]" style={{ animation: "marquee-x 38s linear infinite" }}>
            {[...FEATURES, ...FEATURES].map((f, i) => (
              <div key={i} className="w-72 shrink-0 rounded-2xl border border-slate-200 bg-white/90 p-5 transition duration-300 hover:-translate-y-1 hover:border-brand-200 hover:shadow-xl hover:shadow-brand-500/10">
                <span className={`grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br ${f.c} text-white shadow-md`}><svg {...ico}><path d={f.i} /></svg></span>
                <p className="mt-4 font-bold text-slate-900">{f.t}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </Slide>

      <Slide>
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-ink to-[#2a1f4d] px-6 py-16 text-center text-white sm:px-12">
            <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-fuchsia-500/30 blur-3xl" aria-hidden />
            <div className="absolute -bottom-12 -left-10 h-48 w-48 rounded-full bg-brand-500/30 blur-3xl" aria-hidden />
            <h2 className="relative text-balance text-3xl font-extrabold tracking-tight sm:text-4xl">Ready for your AI interview?</h2>
            <p className="relative mx-auto mt-3 max-w-md text-white/70">Choose a role, upload your resume and book your slot. It takes about a minute.</p>
            <div className="relative mt-7"><Link href="/apply" className="btn-sheen inline-flex items-center gap-2 rounded-full bg-white px-8 py-3.5 text-sm font-bold text-ink shadow-xl transition hover:-translate-y-0.5">Apply now</Link></div>
          </div>
        </Reveal>
      </Slide>

      <AutoScroll count={6} />
    </>
  );
}
