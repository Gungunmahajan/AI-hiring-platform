import Link from "next/link";

export const BRAND = "AI Recruit";

export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <rect width="40" height="40" rx="11" fill="#5734f0" />
      <path d="M12 26l5.5-13h1.5L24.5 26M14.2 21.5h8.6" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="29" cy="13" r="2.4" fill="#d9f99d" />
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className="group flex items-center gap-2.5" aria-label={`${BRAND} home`}>
      <span className="transition group-hover:-rotate-6"><LogoMark /></span>
      <span className={`font-display text-[1.35rem] font-semibold tracking-tight ${light ? "text-white" : "text-ink"}`}>{BRAND}</span>
    </Link>
  );
}
