// Interview availability: which start times candidates may book, and whether one is still free.
// Server-only rules; the booking page only displays what /api/scheduling/available-slots returns.
import type { Interview } from "./interviewTypes";

export const SLOT_CONFIG = {
  hostTimeZone: "Asia/Kolkata",
  hostOffsetMin: 330, // IST, no daylight saving
  openMin: 9 * 60, // first start 09:00 IST
  closeMin: 18 * 60, // last interview ends by 18:00 IST
  stepMin: 30,
  durationMin: 30,
  workdays: [1, 2, 3, 4, 5, 6], // Mon–Sat (0 = Sunday)
  leadMin: 120, // book at least 2 hours ahead
  horizonDays: 30,
  capacity: 1, // interviews per slot — 1 means no double bookings
} as const;

const MIN = 60_000;
const DAY = 86_400_000;

/** Statuses that hold a slot. */
const HOLDS_SLOT: Interview["status"][] = ["scheduled", "in_progress"];

export function bookingWindow(now: number) {
  return { earliest: now + SLOT_CONFIG.leadMin * MIN, latest: now + SLOT_CONFIG.horizonDays * DAY };
}

/** All bookable start times (ms) in [from, to), ignoring existing bookings. */
export function generateSlots(from: number, to: number, now: number): number[] {
  const c = SLOT_CONFIG;
  const { earliest, latest } = bookingWindow(now);
  const lo = Math.max(from, earliest);
  const hi = Math.min(to, latest + 1);
  const out: number[] = [];
  if (lo >= hi) return out;

  const off = c.hostOffsetMin * MIN;
  // Midnight (host time) of the first day, expressed in UTC ms.
  let dayStart = Math.floor((lo + off) / DAY) * DAY - off;
  for (; dayStart < hi; dayStart += DAY) {
    const weekday = new Date(dayStart + off).getUTCDay();
    if (!(c.workdays as readonly number[]).includes(weekday)) continue;
    for (let m = c.openMin; m + c.durationMin <= c.closeMin; m += c.stepMin) {
      const t = dayStart + m * MIN;
      if (t >= lo && t < hi) out.push(t);
    }
  }
  return out;
}

/** True if `at` is exactly one of the published start times (right grid, day, hours and window). */
export function isPublishedSlot(at: number, now: number): boolean {
  return generateSlots(at, at + 1, now).includes(at);
}

/** Bookings that overlap a slot starting at `at`. */
function overlapping(all: Interview[], at: number) {
  const len = SLOT_CONFIG.durationMin * MIN;
  return all.filter((i) => HOLDS_SLOT.includes(i.status) && Math.abs(new Date(i.scheduledAt).getTime() - at) < len);
}

export function isSlotTaken(all: Interview[], at: number): boolean {
  return overlapping(all, at).length >= SLOT_CONFIG.capacity;
}

/** Free start times in [from, to). */
export function availableSlots(all: Interview[], from: number, to: number, now: number): number[] {
  return generateSlots(from, to, now).filter((t) => !isSlotTaken(all, t));
}
