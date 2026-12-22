import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CandidateShell } from "@/components/CandidateShell";
import { loadApplication, type ApplicationView } from "@/lib/application";

export const metadata: Metadata = { title: "Application submitted — AI Recruit", robots: { index: false } };

// Success page (after applying): match score out of 10 vs the JD + HR input, the breakdown, where the candidate is in
// the process, and — when the score is at or above HR's cutoff — the button to schedule the AI interview.
export default function Page({ params }: { params: Promise<{ ref: string }> }) {
  return (
    <CandidateShell>
      <main className="relative mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
        <Suspense fallback={<Skeleton />}>
          <Result params={params} />
        </Suspense>
      </main>
    </CandidateShell>
  );
}

function Skeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
      <div className="h-[520px] animate-pulse rounded-[2rem] bg-white/70" />
      <div className="h-[520px] animate-pulse rounded-[2rem] bg-white/70" />
    </div>
  );
}

async function Result({ params }: { params: Promise<{ ref: string }> }) {
  await connection();
  const { ref } = await params;
  const r = await loadApplication(ref);
  if (!r.ok)
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-red-100 bg-white p-8 text-center shadow-sm">
        <p className="font-semibold">We couldn&apos;t open this application</p>
        <p className="mt-1 text-sm text-ink/60">{r.error}</p>
      </div>
    );
  return <View view={r.view} refStr={ref} />;
}

type Band = "shortlisted" | "review" | "rejected";
// The score and the band are never shown to the candidate. Shortlisted candidates see the Schedule button; everyone else gets
// the same neutral "we'll be in touch" message, so nobody is told they were not shortlisted.
const GLOW = "shadow-brand-500/30";

function View({ view, refStr }: { view: ApplicationView; refStr: string }) {
  const { result, job } = view;
  const band = (result.band as Band | undefined) ?? (view.eligible ? "shortlisted" : "review");
  const first = view.candidate.name.split(" ")[0] || "there";
  const shortlisted = band === "shortlisted";
  const headline = shortlisted ? `Great, ${first}!` : `Thank you, ${first}`;
  const message = shortlisted ? "Your resume has been received. You can schedule your AI interview now." : "Your resume has been received. Our team will get in touch with the next steps.";

  return (
    <div className="mx-auto max-w-xl">
      <Link href="/" className="group mb-6 inline-flex items-center gap-2 rounded-full bg-white/80 px-4 py-2 text-sm font-semibold text-ink/70 shadow-sm transition hover:bg-white hover:text-brand-700">
        <svg className="transition-transform group-hover:-translate-x-0.5" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
        Back to roles
      </Link>

      <section className="rise relative overflow-hidden rounded-[2rem] border border-white bg-white text-center shadow-[0_40px_100px_-50px_rgba(76,29,149,0.55)]">
        <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-brand-100/70 to-transparent" aria-hidden />
        <div className="relative p-8 pb-6 sm:p-10 sm:pb-7">
          <span className="relative mx-auto grid h-20 w-20 place-items-center">
            <span className="absolute inset-0 rounded-full bg-emerald-400/30" style={{ animation: "wave-out 2.2s ease-out infinite" }} />
            <span className="animate-pop relative grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-lg shadow-emerald-500/30">
              <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" strokeDasharray="24" style={{ animation: "tick-in .7s .3s ease-out both" }} /></svg>
            </span>
          </span>
          <h1 className="animate-fade-up mt-6 text-3xl font-bold tracking-tight sm:text-4xl">{headline}</h1>
          <p className="animate-fade-up mx-auto mt-3 max-w-md text-slate-600" style={{ animationDelay: "120ms" }}>{message}</p>
          <p className="mt-4 inline-block rounded-full border border-brand-100 bg-brand-50/70 px-4 py-1.5 text-xs font-semibold text-brand-700">{job.title}</p>
        </div>

        <Progress shortlisted={shortlisted} booked={view.booking?.status === "scheduled"} />

        <div className="border-t border-slate-100 bg-slate-50/60 p-6 text-left">
          <NextStep view={view} refStr={refStr} glow={GLOW} />
        </div>
      </section>
    </div>
  );
}

function Progress({ shortlisted, booked }: { shortlisted: boolean; booked: boolean }) {
  const steps = ["Resume received", "Schedule interview", "AI interview", "Result"];
  const done = booked ? 2 : shortlisted ? 1 : 1;
  const now = booked ? 2 : shortlisted ? 1 : -1;
  return (
    <ol className="mx-auto grid max-w-md grid-cols-4 gap-1 px-6 pb-7">
      {steps.map((t, i) => {
        const complete = i < done;
        const active = i === now;
        return (
          <li key={t} className="animate-fade-up flex flex-col items-center text-center" style={{ animationDelay: `${250 + i * 120}ms` }}>
            <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${complete ? "bg-emerald-500 text-white" : active ? "bg-brand-600 text-white ring-4 ring-brand-100" : "bg-slate-100 text-slate-400"}`}>{complete ? "✓" : i + 1}</span>
            <span className={`mt-2 text-[11px] font-semibold leading-tight ${complete || active ? "text-slate-800" : "text-slate-400"}`}>{t}</span>
          </li>
        );
      })}
    </ol>
  );
}

function NextStep({ view, refStr, glow }: { view: ApplicationView; refStr: string; glow: string }) {
  const href = `/interview/schedule/${refStr}`;
  const label = view.roundLabel;
  if (view.finalDecision === "selected") return <Note tone="good" title="You have been selected!">We will contact you with the next steps.</Note>;
  if (view.finalDecision === "rejected") return <Note tone="muted" title="Thank you for your time">We are not moving forward with this application right now.</Note>;
  if (view.booking && view.booking.status === "scheduled")
    return (
      <Note tone="good" title={`${label} is booked`}>
        {new Date(view.booking.startsAt).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: view.booking.timezone })}
        {" · "}
        {view.booking.durationMin} min. The joining link is in your email.{" "}
        <Link href={href} className="font-semibold underline">View booking</Link>
      </Note>
    );
  if (/^r\d+_done$/.test(view.stage) || view.booking)
    return <Note tone="muted" title="Interview completed">We will email you once your results are ready.</Note>;
  if (view.eligible)
    return (
      <div className="rounded-3xl bg-gradient-to-br from-ink to-[#2a1f4d] p-6 text-white">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/60">Next step</p>
        <p className="mt-1 text-lg font-bold">{label} · AI interview</p>
        <p className="mt-1 text-sm text-white/65">Pick a date and time. You&apos;ll get an email with the joining link and a calendar invite.</p>
        <Link
          href={href}
          className={`btn-sheen group mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-6 py-4 text-base font-bold text-ink shadow-xl ${glow} transition hover:-translate-y-0.5`}
        >
          Schedule interview
          <svg className="transition-transform group-hover:translate-x-1" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M12 5l7 7-7 7" /></svg>
        </Link>
      </div>
    );
  return <Note tone="good" title="We have your details">Our team will review your profile and email you about the next steps.</Note>;
}

function Note({ tone, title, children }: { tone: "good" | "warn" | "muted"; title: string; children: React.ReactNode }) {
  const cls = tone === "good" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : tone === "warn" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-ink/10 bg-ink/[0.03] text-ink/75";
  return (
    <div className={`rounded-2xl border px-5 py-4 ${cls}`}>
      <p className="font-semibold">{title}</p>
      <p className="mt-0.5 text-sm opacity-80">{children}</p>
    </div>
  );
}
