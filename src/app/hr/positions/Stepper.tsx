import Link from "next/link";

// The 4 steps of setting up a job (the names come from the HR flow sheet): JD Builder, JD, Interview Questions, Interview Flow.
// A slim strip: it shows where HR is without taking space from the page.
const STEPS: string[] = ["JD Builder", "JD", "Interview Questions", "Interview Flow"];

export function Stepper({ current, id }: { current: number; id?: string }) {
  const href = (i: number) => (i === 0 ? (id ? `/hr/positions/${id}/builder` : "/hr/positions/new") : !id ? null : i === 1 ? `/hr/positions/${id}` : i === 2 ? `/hr/positions/${id}/questions` : `/hr/positions/${id}/flow`);
  const back = current <= 0 || !id ? "/hr/positions" : href(current - 1) ?? "/hr/positions";
  const backText = current <= 0 || !id ? "Back to jobs" : `Back to ${STEPS[current - 1]}`;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
    <Link href={back} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-brand-200 bg-white px-3.5 py-1.5 text-[13px] font-semibold text-brand-700 shadow-sm transition hover:bg-brand-50"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>{backText}</Link>
    <nav aria-label="Job setup steps" className="overflow-x-auto [scrollbar-width:none]">
      <ol className="flex min-w-max items-center gap-1.5 text-[13px]">
        {STEPS.map((label, i) => {
          const done = i < current;
          const on = i === current;
          const to = href(i);
          const body = (
            <>
              <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${on ? "bg-brand-600 text-white" : done ? "bg-brand-100 text-brand-700" : "bg-ink/8 text-ink/45"}`}>
                {done ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : i + 1}
              </span>
              <span className={`font-semibold ${on ? "text-brand-700" : done ? "text-ink/75" : "text-ink/45"}`}>{label}</span>
            </>
          );
          return (
            <li key={label} aria-current={on ? "step" : undefined} className="flex items-center gap-1.5">
              {to && !on ? <Link href={to} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition hover:bg-white">{body}</Link> : <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 ${on ? "bg-white shadow-sm ring-1 ring-brand-200" : ""}`}>{body}</span>}
              {i < STEPS.length - 1 && <span aria-hidden className={`h-px w-5 sm:w-8 ${i < current ? "bg-brand-400" : "bg-ink/15"}`} />}
            </li>
          );
        })}
      </ol>
    </nav>
    </div>
  );
}
