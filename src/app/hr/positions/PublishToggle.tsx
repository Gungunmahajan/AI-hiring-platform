"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setPublished } from "./actions";

export function PublishToggle({ id, open }: { id: string; open: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() => start(async () => { await setPublished(id, !open); router.refresh(); })}
      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${open ? "border border-ink/15 text-ink/70 hover:bg-slate-50" : "bg-emerald-600 text-white hover:bg-emerald-700"}`}
    >
      {pending ? "…" : open ? "Unpublish" : "Publish"}
    </button>
  );
}
