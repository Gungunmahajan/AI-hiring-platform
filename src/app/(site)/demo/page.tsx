import type { Metadata } from "next";
import { DemoForm } from "./DemoForm";

export const metadata: Metadata = { title: "Demo interview — AI Recruit", robots: { index: false } };

export default function DemoPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-b from-white via-[#f8f6ff] to-[#efeaff] px-4 py-10 text-ink">
      <div className="w-full max-w-md rounded-3xl border border-ink/10 bg-white p-7 text-center shadow-[0_12px_40px_-12px_rgba(79,70,229,0.2)] sm:p-9">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand-600 text-lg font-bold text-white">A</span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">Try a demo interview</h1>
        <p className="mt-1.5 text-sm text-ink/60">See how the AI interview works. Enter your name to open a sample interview.</p>
        <DemoForm needCode={process.env.DEMO_OPEN !== "1"} />
        {process.env.NODE_ENV !== "production" && process.env.DEMO_ACCESS_CODE && process.env.DEMO_OPEN !== "1" && ( // local testing only: never shown in a production build
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Test code (local only): <b className="font-mono">{process.env.DEMO_ACCESS_CODE}</b></p>
        )}
      </div>
    </div>
  );
}
