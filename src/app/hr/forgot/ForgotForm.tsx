"use client";
import Link from "next/link";
import { useState } from "react";
import { LogoMark } from "@/components/Logo";

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/hr/forgot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) return setErr(d.error ?? "Something went wrong.");
    setDone(true);
  }

  return (
    <div className="w-full max-w-sm">
      <LogoMark />
      <h1 className="mt-5 text-2xl font-bold tracking-tight">Forgot your password?</h1>
      {done ? (
        <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900" role="status">
          If an account exists for <b>{email}</b>, we have emailed a link to reset the password. It works for 1 hour. Check your spam folder too.
        </div>
      ) : (
        <form onSubmit={submit}>
          <p className="mt-1 text-sm text-ink/60">Enter your work email and we will send you a reset link.</p>
          <label className="mt-6 block text-sm font-medium">
            Work email
            <input type="email" required autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5 w-full rounded-xl border border-ink/15 px-3.5 py-2.5 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100" />
          </label>
          {err && <p className="mt-3 text-sm text-red-600" role="alert">{err}</p>}
          <button disabled={busy || !email} className="mt-6 w-full rounded-xl bg-ink py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-50">{busy ? "Sending…" : "Send reset link"}</button>
        </form>
      )}
      <p className="mt-5 text-center text-sm text-ink/60"><Link href="/hr/login" className="font-semibold text-brand-700 hover:underline">Back to sign in</Link></p>
    </div>
  );
}
