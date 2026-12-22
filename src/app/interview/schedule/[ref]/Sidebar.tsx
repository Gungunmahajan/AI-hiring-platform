import type { ApplicationView } from "@/lib/application";

const ico = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

const IcBriefcase = () => <svg {...ico}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></svg>;
const IcCal = () => <svg {...ico}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18M9 15l2 2 4-4" /></svg>;
const IcCheckCircle = () => <svg {...ico}><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16 9.8" /></svg>;

const STEPS = ["Resume Screening", "Schedule Interview", "AI Interview", "Evaluation & Result"];

export function Sidebar({ view }: { view: ApplicationView }) {
  const { job } = view;
  const rejected = false; // the resume score is for HR only: candidates never see a mismatch here
  return (
    <aside className="rounded-2xl border border-ink/10 bg-white p-4 shadow-[0_8px_30px_-18px_rgba(87,52,240,0.3)]" aria-label="Applied role">
      <div className="px-1 pt-1">
        <p className="text-xs font-medium text-ink/60">Candidate</p>
        <p className="text-lg leading-tight font-bold text-ink">{view.candidate.name}</p>
        <div className="mt-3 flex items-start gap-3">
          <span className="mt-0.5 text-brand-600"><IcBriefcase /></span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink/60">Applied Role</p>
            <h2 className="text-base leading-tight font-bold text-ink">{job.title}</h2>
          </div>
        </div>
      </div>

      <hr className="my-4 border-ink/10" />

      <div className="flex items-center gap-2.5 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-ink">
        <span className="text-emerald-600"><IcCheckCircle /></span>Application Submitted
      </div>

      <ol className="mt-3">
        {STEPS.map((s, i) => {
          const done = i === 0;
          const active = i === 1;
          return (
            <li key={s} className="relative" aria-current={active ? "step" : undefined}>
              {i < STEPS.length - 1 && <span className="absolute top-8 left-[21px] h-[calc(100%-1rem)] w-px bg-ink/15" />}
              <div className={`flex items-center gap-3 rounded-lg px-3 py-2.5 ${active ? "bg-brand-50" : ""}`}>
                {done ? (
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-white ${rejected ? "bg-red-500" : "bg-brand-600"}`}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{rejected ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M5 12.5l4.5 4.5L19 7.5" />}</svg>
                  </span>
                ) : active ? (
                  <span className="text-brand-600"><IcCal /></span>
                ) : (
                  <span className="h-5 w-5 shrink-0 rounded-full border-[1.5px] border-ink/30" />
                )}
                <div className="min-w-0">
                  <p className={`text-sm ${active ? "font-semibold text-brand-700" : "font-medium text-ink"}`}>{s}</p>
                  {done && <p className="text-xs text-ink/55">Completed</p>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
