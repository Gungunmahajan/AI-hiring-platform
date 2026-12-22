"use client";
import { useEffect, useState } from "react";

/** The link candidates use to open this job: shown in full, with Open and Copy. */
export function CopyLink({ path }: { path: string }) {
  const [url, setUrl] = useState(path);
  const [done, setDone] = useState(false);
  useEffect(() => setUrl(window.location.origin + path), [path]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setDone(true);
      window.setTimeout(() => setDone(false), 1800);
    } catch {
      /* clipboard blocked: the link is still shown to copy by hand */
    }
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Candidate link" className="min-w-0 flex-1 rounded-xl border border-ink/15 bg-slate-50 px-3.5 py-2.5 text-sm text-ink/80 outline-none" />
      <button type="button" onClick={copy} className="rounded-xl border border-ink/15 bg-white px-4 py-2.5 text-sm font-semibold hover:border-brand-300 hover:text-brand-700">{done ? "Copied ✓" : "Copy link"}</button>
      <a href={path} target="_blank" rel="noreferrer" className="btn-sheen rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white">Open live job ↗</a>
    </div>
  );
}
