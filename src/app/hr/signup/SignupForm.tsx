"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogoMark } from "@/components/Logo";

const input = "mt-1.5 w-full rounded-xl border border-ink/15 px-3.5 py-2.5 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100";
const SIZES = ["1-10", "11-50", "51-200", "201-1000", "1000+"];

export function SignupForm() {
  const router = useRouter();
  const [f, setF] = useState({ name: "", email: "", password: "", company: "", website: "", size: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/hr/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(f) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) return setErr(d.error ?? "Could not create the account.");
    router.replace("/hr/positions/new"); // first step of the HR flow: JD Builder
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="w-full max-w-md rounded-3xl border border-brand-100 bg-white p-8 shadow-[0_30px_80px_-40px_rgba(76,29,149,0.35)] lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
      <LogoMark />
      <h1 className="mt-5 text-2xl font-bold tracking-tight">Create your HR account</h1>
      <p className="mt-1 text-sm text-ink/60">Sign up, add a job description, and we prepare the interview questions for you.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">Your name<input required autoFocus autoComplete="name" value={f.name} onChange={set("name")} className={input} /></label>
        <label className="block text-sm font-medium">Company name<input required value={f.company} onChange={set("company")} className={input} /></label>
      </div>
      <label className="mt-4 block text-sm font-medium">Work email<input required type="email" autoComplete="email" value={f.email} onChange={set("email")} className={input} /></label>
      <label className="mt-4 block text-sm font-medium">Password <span className="font-normal text-ink/45">(8+ characters)</span><input required type="password" minLength={8} autoComplete="new-password" value={f.password} onChange={set("password")} className={input} /></label>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">Website <span className="font-normal text-ink/45">(optional)</span><input value={f.website} onChange={set("website")} placeholder="company.com" className={input} /></label>
        <label className="block text-sm font-medium">Company size <span className="font-normal text-ink/45">(optional)</span>
          <select value={f.size} onChange={set("size")} className={input}>
            <option value="">Select</option>
            {SIZES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
      </div>
      {err && <p className="mt-4 text-sm text-red-600" role="alert">{err}</p>}
      <button disabled={busy} className="mt-6 w-full rounded-xl bg-ink py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-50">{busy ? "Creating account…" : "Create account"}</button>
      <p className="mt-5 text-center text-sm text-ink/60">Already have an account? <Link href="/hr/login" className="font-semibold text-brand-700 hover:underline">Sign in</Link></p>
    </form>
  );
}
