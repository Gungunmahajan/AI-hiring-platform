"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

type Result = {
  status: "ok" | "too_early" | "in_progress" | "invalid" | "revoked" | "expired" | "cancelled" | "finished";
  jobTitle?: string;
  candidateName?: string;
  startsAt?: string;
  durationMin?: number;
  timezone?: string;
  opensAt?: string;
  serverTime?: string;
};

/** Where the room keeps the link token (sessionStorage: not in the URL, gone when the tab closes). */
const joinTokenKey = (id: string) => `join-token:${id}`;

const MESSAGES: Record<string, { title: string; body: string }> = {
  invalid: { title: "This link isn’t valid", body: "Please open the joining link from your confirmation email exactly as it was sent. If it still doesn’t work, contact support." },
  revoked: { title: "This link has been replaced", body: "Your interview was rescheduled, so this older link no longer works. Please use the link in your most recent email." },
  expired: { title: "This interview link has expired", body: "The joining window for this interview has closed. Please book a new interview time." },
  cancelled: { title: "This interview was cancelled", body: "You can’t join a cancelled interview. Please book a new time if you’d still like to interview." },
  finished: { title: "This interview is already finished", body: "Thanks for taking part. We will be in touch soon." },
};

function fmtDuration(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d) return `${d}d ${h}h ${m}m`;
  if (h) return `${h}h ${m}m`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function JoinClient({ id, token }: { id: string; token: string }) {
  const router = useRouter();
  const [res, setRes] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(0); // server-corrected clock, updated every second
  const skew = useRef(0); // server clock − browser clock, so the countdown doesn't trust the candidate's clock
  const entered = useRef(false);

  /** Asks the server about this link. State is only set in the callbacks (never synchronously in an effect). */
  const check = useCallback(() => {
    fetch("/api/join/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ interviewId: id, token }),
      cache: "no-store",
    })
      .then(async (r) => {
        const d = (await r.json()) as Result & { error?: string };
        if (!r.ok) throw new Error(d.error ?? "We couldn’t verify your link.");
        if (d.serverTime) skew.current = Date.parse(d.serverTime) - Date.now();
        setErr(null);
        setRes(d);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "We couldn’t verify your link."));
  }, [id, token]);

  useEffect(() => {
    check();
  }, [check]);

  useEffect(() => {
    const tickNow = () => setNow(Date.now() + skew.current);
    const first = setTimeout(tickNow, 0);
    const t = setInterval(tickNow, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);

  const opensAt = res?.opensAt ? Date.parse(res.opensAt) : 0;

  // When the countdown reaches zero, re-validate on the server (it decides, not this clock).
  useEffect(() => {
    if (res?.status === "too_early" && opensAt && now >= opensAt + 1000) check();
  }, [now, res, opensAt, check]);

  // Valid link → hand the token to the room (never via the URL) and go in.
  useEffect(() => {
    if ((res?.status === "ok" || res?.status === "in_progress") && !entered.current) {
      entered.current = true;
      sessionStorage.setItem(joinTokenKey(id), token);
      router.replace(`/interview/room/${id}`);
    }
  }, [res, id, token, router]);

  const when = (iso: string, tz: string) =>
    new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(Date.parse(iso));

  return (
    <main className="grid min-h-screen place-items-center bg-white px-4 py-10 text-slate-900">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-[0_8px_40px_-12px_rgba(30,64,175,0.15)] sm:p-9">
        {!res && !err && <Status icon="spin" title="Verifying your link…" body="One moment while we check your interview booking." />}
        {err && !res && (
          <>
            <Status icon="warn" title="Couldn’t verify your link" body={err} />
            <button onClick={() => check()} className="mt-6 w-full rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700">Try again</button>
          </>
        )}
        {res && res.status === "too_early" && res.startsAt && res.timezone && !(opensAt && now >= opensAt) && (
          <>
            <Status icon="clock" title="Your interview hasn’t started yet" body={`${res.jobTitle} · scheduled for`} />
            <p className="mt-1 text-lg font-semibold">{when(res.startsAt, res.timezone)}</p>
            <div className="mt-6 rounded-xl bg-blue-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">The room opens in</p>
              <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-blue-700">{fmtDuration(opensAt - now)}</p>
              <p className="mt-1 text-xs text-blue-700/70">You can join 10 minutes before your start time. Keep this page open.</p>
            </div>
          </>
        )}
        {res && (res.status === "ok" || res.status === "in_progress" || (res.status === "too_early" && opensAt > 0 && now >= opensAt)) && <Status icon="spin" title="Connecting to the call…" body="Getting your interview room ready. Next you will check your camera, microphone and screen." />}
        {res && MESSAGES[res.status] && (
          <>
            <Status icon={res.status === "finished" ? "check" : "warn"} title={MESSAGES[res.status].title} body={MESSAGES[res.status].body} />
            {(res.status === "expired" || res.status === "cancelled") && (
              <a href="/interview/book" className="mt-6 inline-block w-full rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700">Book a new interview</a>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function Status({ icon, title, body }: { icon: "spin" | "warn" | "clock" | "check"; title: string; body: string }) {
  const tone = icon === "warn" ? "bg-amber-100 text-amber-600" : icon === "check" ? "bg-emerald-100 text-emerald-600" : "bg-blue-100 text-blue-600";
  return (
    <>
      <span className={`mx-auto grid h-14 w-14 place-items-center rounded-full text-2xl font-bold ${tone}`} aria-hidden>
        {icon === "spin" ? <span className="h-6 w-6 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" /> : icon === "clock" ? "◷" : icon === "check" ? "✓" : "!"}
      </span>
      <h1 className="mt-5 text-xl font-bold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">{body}</p>
    </>
  );
}
