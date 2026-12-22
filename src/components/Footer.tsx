import Link from "next/link";
import { BRAND, Logo } from "./Logo";

export function Footer() {
  return (
    <footer className="border-t border-line bg-paper">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink/60">
            Hiring with candor. AI that understands candidates, explains every score with evidence and keeps humans in
            charge of the final decision.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold">Product</h4>
          <ul className="mt-4 space-y-2 text-sm text-ink/60">
            <li><Link className="hover:text-ink" href="/#how">How it works</Link></li>
            <li><Link className="hover:text-ink" href="/#features">Features</Link></li>
            <li><Link className="hover:text-ink" href="/#recruiters">For HR teams</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold">Candidates</h4>
          <ul className="mt-4 space-y-2 text-sm text-ink/60">
            <li><Link className="hover:text-ink" href="/jobs">Browse jobs</Link></li>
            <li><Link className="hover:text-ink" href="/jobs/ai-engineer/apply">Try the role-match</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line py-6 text-center text-xs text-ink/45">
        © 2026 {BRAND} · AI recommendations are always reviewed by humans.
      </div>
    </footer>
  );
}
