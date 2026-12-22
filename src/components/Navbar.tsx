import Link from "next/link";
import { Logo } from "./Logo";

const links = [
  { href: "/#how", label: "How it works" },
  { href: "/#features", label: "Product" },
  { href: "/#recruiters", label: "For HR" },
  { href: "/jobs", label: "Jobs" },
];

export function Navbar() {
  return (
    <header className="sticky top-0 z-50 px-3 pt-3 sm:px-6">
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full border border-line bg-white/80 pl-4 pr-2 shadow-[0_8px_30px_-12px_rgba(18,16,22,0.15)] backdrop-blur-xl">
        <Logo />
        <div className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-full px-4 py-2 text-sm font-medium text-ink/65 transition hover:bg-paper hover:text-ink">
              {l.label}
            </Link>
          ))}
        </div>
        <Link href="/jobs" className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600">
          Apply now
        </Link>
      </nav>
    </header>
  );
}
