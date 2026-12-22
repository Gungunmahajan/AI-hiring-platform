import { LogoMark } from "@/components/Logo";
import { BackButton } from "./BackButton";

const STEPS = [
  ["Create your account", "Sign up with your company in one minute."],
  ["Add a job description", "Write it, paste it, or let the AI draft it."],
  ["Set the interview questions", "Add your own, or use the AI suggestions."],
  ["Get scores and recordings", "Every candidate is interviewed by the AI and scored."],
];

/** Two-panel layout for HR sign in / sign up: what the HR side does on the left, the form on the right. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen bg-white text-ink lg:grid-cols-[1.05fr_1fr]">
      <aside style={{ backgroundImage: "linear-gradient(135deg, #4524cc, #5734f0 55%, #c026d3)" }} className="relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
        <div aria-hidden className="absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-fuchsia-300/20 blur-3xl" />
        <div className="relative flex items-center gap-2.5"><LogoMark /><span className="text-lg font-bold">AI Recruit <span className="font-medium text-white/70">· HR</span></span></div>
        <div className="relative">
          <h2 className="max-w-md text-balance text-4xl font-extrabold leading-tight tracking-tight">Hire with AI interviews. See every score.</h2>
          <ol className="mt-9 space-y-5">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/20 text-sm font-bold ring-1 ring-white/30">{i + 1}</span>
                <span><b className="block">{t}</b><span className="text-sm text-white/75">{d}</span></span>
              </li>
            ))}
          </ol>
        </div>
        <p className="relative text-xs text-white/60">You only see your own company&apos;s jobs, applicants and interviews.</p>
      </aside>
      <section className="relative grid place-items-center bg-gradient-to-b from-white to-brand-50/40 px-4 py-16">
        <div className="absolute left-4 top-4 sm:left-6 sm:top-6"><BackButton /></div>
        {children}
      </section>
    </main>
  );
}
