"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { startDemo } from "./actions";

export function DemoForm({ needCode = true }: { needCode?: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent, survey = false) {
    e.preventDefault();
    setErr("");
    if (needCode && !code.trim()) return setErr("Enter the access code.");
    start(async () => {
      const r = await startDemo(code, name, survey);
      if (!r.ok) return setErr(r.error);
      sessionStorage.setItem(`demo-code:${r.id}`, r.roomCode); // the room reads it and fills in its own access code
      router.push(r.roomUrl);
    });
  }

  const field = "mt-1.5 w-full rounded-xl border border-ink/12 bg-slate-50/70 px-3.5 py-3 text-sm outline-none transition focus:border-brand-500 focus:bg-white focus:ring-4 focus:ring-brand-100";
  return (
    <form onSubmit={submit} className="mt-6 space-y-4 text-left">
      <label className="block text-[13px] font-semibold text-ink/80">
        Your name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className={field} />
      </label>
      {needCode && <label className="block text-[13px] font-semibold text-ink/80">
        Access code
        <input value={code} onChange={(e) => setCode(e.target.value)} type="password" autoComplete="off" className={field} />
      </label>}
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <button disabled={pending} className="btn-sheen w-full rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-60">{pending ? "Opening…" : "Start demo interview →"}</button>
      <button type="button" disabled={pending} onClick={(e) => submit(e, true)} className="w-full rounded-xl border border-ink/15 bg-white px-6 py-3 text-sm font-semibold text-ink transition hover:bg-slate-50 disabled:opacity-60">Try the survey form instead</button>
    </form>
  );
}
