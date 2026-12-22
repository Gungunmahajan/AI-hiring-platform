"use client";

import { useEffect, useRef } from "react";

export type ConfirmedBooking = {
  id: string;
  scheduledAt: string; // ISO (UTC)
  durationMin: number;
  timezone: string;
  jobTitle: string;
  name: string;
  email: string;
  emailStatus: "sent" | "retrying" | "pending" | "failed";
};

/** Shown on the booking page itself, only after the server has saved the booking. */
export function BookingConfirmedModal({ booking: b, onClose }: { booking: ConfirmedBooking; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const start = Date.parse(b.scheduledAt);
  const date = new Intl.DateTimeFormat("en-US", { timeZone: b.timezone, weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(start);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: b.timezone, hour: "numeric", minute: "2-digit" });
  const zone = new Intl.DateTimeFormat("en-US", { timeZone: b.timezone, timeZoneName: "short" }).formatToParts(start).find((x) => x.type === "timeZoneName")?.value ?? b.timezone;
  const range = `${time.format(start)} – ${time.format(start + b.durationMin * 60_000)} (${zone})`;
  const emailed = b.emailStatus === "sent";

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="booked-title"
        onClick={(e) => e.stopPropagation()}
        className="animate-pop w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-2xl shadow-blue-900/20 sm:p-8"
      >
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <h2 id="booked-title" className="mt-5 text-2xl font-bold tracking-tight text-slate-900">Your AI Interview Has Been Scheduled!</h2>
        <p className="mt-1.5 text-sm text-slate-500">You&apos;re all set, {b.name.split(" ")[0]}.</p>

        <dl className="mt-6 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/60 text-left text-sm">
          <Row label="Candidate" value={b.name} />
          <Row label="Job role" value={b.jobTitle} />
          <Row label="Date" value={date} />
          <Row label="Time" value={range} />
          <Row label="Duration" value={`${b.durationMin} minutes`} />
          <Row label="Confirmation sent to" value={b.email} />
        </dl>

        <p className={`mt-5 rounded-lg px-4 py-3 text-sm ${emailed ? "bg-blue-50 text-blue-800" : "bg-amber-50 text-amber-800"}`} role="status">
          {emailed
            ? "An interview confirmation email with your joining link has been sent. Please check your inbox (and spam folder)."
            : "Your interview is booked. We couldn’t send the confirmation email just yet — we’re retrying automatically and it should arrive shortly."}
        </p>

        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="mt-6 w-full rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:bg-blue-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
        >
          Close
        </button>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-2.5">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-right font-semibold text-slate-900">{value}</dd>
    </div>
  );
}
