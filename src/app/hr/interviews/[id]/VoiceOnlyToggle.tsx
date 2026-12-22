"use client";

import { useState } from "react";

// HR approves a camera-free (voice-only) interview, e.g. for accessibility or a candidate without a camera.
export function VoiceOnlyToggle({ id, initial }: { id: string; initial: boolean }) {
  const [approved, setApproved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setErr(null);
    const r = await fetch(`/api/interviews/${id}/voice-only`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approved: !approved }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok) setApproved(d.voiceOnlyApproved);
    else setErr(d.error ?? "Could not update.");
    setBusy(false);
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-paper px-4 py-3 text-sm">
      <span className="font-semibold">Voice-only interview</span>
      <span className="text-ink/55">{approved ? "Approved — the candidate may join without a camera." : "Not approved — camera is required."}</span>
      <button onClick={toggle} disabled={busy} className="ml-auto rounded-full bg-ink px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
        {approved ? "Revoke" : "Approve voice-only"}
      </button>
      {err && <span className="w-full text-xs text-red-600">{err}</span>}
    </div>
  );
}
