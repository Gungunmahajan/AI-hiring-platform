"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { LogoMark } from "@/components/Logo";

export function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw !== pw2) return setErr("The two passwords do not match.");
    setBusy(true);
    setErr("");
    const r = await fetch("/api/hr/reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, password: pw }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) return setErr(d.error ?? "Could not reset the password.");
    setDone(true);
  }

  const input = "mt-1.5 w-full rounded-xl border border-ink/15 px-3.5 py-2.5 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100";
  return (
    <div className="w-full max-w-sm">
      <LogoMark />
      <h1 className="mt-5 text-2xl font-bold tracking-tight">Set a new password</h1>
      {done ? (
        <>
          <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900" role="status">Your password was changed. You can sign in now.</div>
          <Link href="/hr/login" className="mt-5 block w-full rounded-xl bg-ink py-3 text-center text-sm font-semibold text-white hover:bg-brand-600">Go to sign in</Link>
        </>
      ) : !token ? (
        <p className="mt-4 text-sm text-red-600">This link is incomplete. <Link href="/hr/forgot" className="font-semibold underline">Request a new one</Link>.</p>
      ) : (
        <form onSubmit={submit}>
          <label className="mt-6 block text-sm font-medium">New password <span className="font-normal text-ink/45">(8+ characters)</span>
            <input type="password" required minLength={8} autoFocus autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className={input} />
          </label>
          <label className="mt-4 block text-sm font-medium">Confirm password
            <input type="password" required minLength={8} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={input} />
          </label>
          {err && <p className="mt-3 text-sm text-red-600" role="alert">{err} {err.includes("expired") && <Link href="/hr/forgot" className="font-semibold underline">Request a new link</Link>}</p>}
          <button disabled={busy || !pw} className="mt-6 w-full rounded-xl bg-ink py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-50">{busy ? "Saving…" : "Change password"}</button>
        </form>
      )}
    </div>
  );
}
