import { Header } from "@/app/interview/schedule/[ref]/Header";

// Shared look for candidate pages: calm light background and a flat top bar.
export function CandidateShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen bg-[#f6f7fb] text-ink">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-gradient-to-b from-white to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[640px] overflow-hidden">
        <div className="blob -left-24 top-10 h-72 w-72 bg-violet-300" />
        <div className="blob right-0 top-0 h-80 w-80 bg-pink-200" style={{ animationDelay: "-5s" }} />
        <div className="blob left-1/3 top-40 h-64 w-64 bg-sky-200" style={{ animationDelay: "-9s" }} />
        <div className="dot-grid absolute inset-0" />
      </div>
      <div className="relative">
        <Header />
        {children}
      </div>
    </div>
  );
}
