"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function AccountChip() {
  const router = useRouter();
  const [me, setMe] = useState<{ name: string; company: string } | null>(null);
  useEffect(() => {
    fetch("/api/hr/me").then((r) => r.json()).then((d) => d.signedIn && setMe({ name: d.name, company: d.company })).catch(() => {});
  }, []);
  async function out() {
    await fetch("/api/hr/logout", { method: "POST" });
    router.replace("/hr/login");
    router.refresh();
  }
  if (!me) return null;
  const initials = (me.name || me.company || "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div className="flex items-center gap-3 text-xs">
      <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-600 text-[13px] font-bold text-white" aria-hidden>{initials}</span>
      <span className="hidden leading-tight sm:block"><b className="block text-[13px] text-ink/85">{me.company}</b><span className="text-ink/50">{me.name}</span></span>
      <button onClick={out} className="rounded-full border border-ink/15 px-3.5 py-1.5 text-[13px] font-semibold text-ink/60 hover:bg-slate-50">Sign out</button>
    </div>
  );
}
