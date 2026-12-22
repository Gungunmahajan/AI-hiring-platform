"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { LogoMark } from "@/components/Logo";

const input = "mt-1.5 w-full rounded-xl border border-ink/15 px-3.5 py-2.5 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100";

export function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [admin, setAdmin] = useState(false);
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch(admin ? "/api/admin/login" : "/api/hr/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(admin ? { password: pw } : { email, password: pw }),
    });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) return setErr(d.error ?? "Sign-in failed.");
    router.replace(next && next.startsWith("/hr") ? next : "/hr");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="w-full max-w-sm rounded-3xl border border-brand-100 bg-white p-8 shadow-[0_30px_80px_-40px_rgba(76,29,149,0.35)] lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
      <LogoMark />
      <h1 className="mt-5 text-2xl font-bold tracking-tight">{admin ? "Admin sign in" : "HR sign in"}</h1>
      <p className="mt-1 text-sm text-ink/60">Job descriptions, interview questions, applicants and scores for your company.</p>
      {!admin && (
        <label className="mt-6 block text-sm font-medium">
          Work email
          <input type="email" autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        </label>
      )}
      <label className="mt-4 block text-sm font-medium">
        Password
        <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} className={input} />
      </label>
      {!admin && <Link href="/hr/forgot" className="mt-2 inline-block text-xs font-semibold text-brand-700 hover:underline">Forgot password?</Link>}
      {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
      <button disabled={busy || !pw || (!admin && !email)} className="mt-6 w-full rounded-xl bg-ink py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-50">
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <p className="mt-5 text-center text-sm text-ink/60">
        New company? <Link href="/hr/signup" className="font-semibold text-brand-700 hover:underline">Create an HR account</Link>
      </p>
      <button type="button" onClick={() => { setAdmin(!admin); setErr(""); }} className="mx-auto mt-3 block text-xs text-ink/40 hover:text-ink/70">
        {admin ? "Back to HR sign in" : "Platform admin? Use the admin password"}
      </button>
    </form>
  );
}
