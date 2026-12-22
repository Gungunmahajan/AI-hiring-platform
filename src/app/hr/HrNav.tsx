import Link from "next/link";
import { AccountChip } from "./AccountChip";

const NAME = "HireFlow"; // the name next to the logo; change it here

const LINKS = [
  { href: "/hr", label: "Workflow" },
  { href: "/hr/positions", label: "Jobs" },
  { href: "/hr/applicants", label: "Applicants" },
  { href: "/hr/interviews", label: "Interviews" },
];

// The HR logo: a gradient tile with a spark, so it reads well on the page background.
function HrLogo() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden>
      <defs>
        <linearGradient id="hrlg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7c5cff" /><stop offset="1" stopColor="#4a2ee0" /></linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" fill="url(#hrlg)" />
      <path d="M11.5 27l6-14h1.6l6 14M14 22.2h9.2" fill="none" stroke="#fff" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30 8.5l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill="#d9f99d" />
    </svg>
  );
}

// No bar and no line: the header sits straight on the page background, so it flows into the page below it.
export function HrNav({ active }: { active: string }) {
  return (
    <header className="relative z-40">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 pb-2 pt-5 sm:px-8">
        <Link href="/hr" className="flex items-center gap-3 whitespace-nowrap">
          <HrLogo />
          <span className="flex items-center gap-2">
            <span className="font-display text-[1.3rem] font-bold tracking-tight text-ink">{NAME}</span>
            <span className="rounded-md bg-brand-600/10 px-1.5 py-0.5 text-[11px] font-bold tracking-wider text-brand-700">HR</span>
          </span>
        </Link>
        <nav className="order-3 flex w-full items-center gap-1 overflow-x-auto rounded-full border border-white/80 bg-white/70 p-1 text-[15px] shadow-[0_6px_24px_-12px_rgba(60,40,160,0.35)] backdrop-blur [scrollbar-width:none] sm:order-none sm:w-auto">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={`whitespace-nowrap rounded-full px-5 py-2 font-semibold transition ${active === l.href ? "bg-brand-600 text-white shadow-sm shadow-brand-600/30" : "text-ink/65 hover:bg-white hover:text-brand-700"}`}>
              {l.label}
            </Link>
          ))}
        </nav>
        <AccountChip />
      </div>
    </header>
  );
}
