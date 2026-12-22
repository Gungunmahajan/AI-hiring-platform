// HR accounts (Hire Talent). An HR person signs up with a company; the Next.js app keeps the session in an HMAC-signed,
// httpOnly cookie that carries the user id and the company id. Everything HR sees is scoped to that company.
// The old shared ADMIN_PASSWORD session still works as a platform-admin login that sees every company.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminConfigured, validSession } from "./adminAuth";

export const HR_COOKIE = "hr_session";
const SESSION_HOURS = 12;

const secret = () => process.env.ADMIN_SESSION_SECRET || `hr|${process.env.ADMIN_PASSWORD ?? ""}|${process.env.INTERVIEW_SERVICE_KEY ?? ""}`;
const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export type HrSession = { userId: string; companyId: string };

export function makeHrSession(s: HrSession, now: number) {
  const exp = now + SESSION_HOURS * 3600_000;
  const payload = `${s.userId}.${s.companyId}.${exp}`;
  return { value: `${payload}.${sign(`hr:${payload}`)}`, maxAge: SESSION_HOURS * 3600 };
}

export function readHrSession(value: string | undefined, now: number): HrSession | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const [userId, companyId, exp, sig] = parts;
  if (!userId || !companyId || !(Number(exp) > now)) return null;
  return same(sig, sign(`hr:${userId}.${companyId}.${exp}`)) ? { userId, companyId } : null;
}

/** Who is signed in: a company HR (scoped to their company), a platform admin (sees all), or nobody. */
export type Scope = { admin: false; userId: string; companyId: string } | { admin: true; userId: null; companyId: null };

export async function hrScope(): Promise<Scope | null> {
  const jar = await cookies();
  const hr = readHrSession(jar.get(HR_COOKIE)?.value, Date.now());
  if (hr) return { admin: false, userId: hr.userId, companyId: hr.companyId };
  if (adminConfigured() && validSession(jar.get(ADMIN_COOKIE)?.value, Date.now())) return { admin: true, userId: null, companyId: null };
  return null;
}

/** For the proxy (cookies come from the request there). */
export function scopeFromCookies(get: (name: string) => string | undefined): boolean {
  return Boolean(readHrSession(get(HR_COOKIE), Date.now()) || (adminConfigured() && validSession(get(ADMIN_COOKIE), Date.now())));
}

/** True when this signed-in person may see data of that company. */
export const canSee = (scope: Scope, companyId: string | null | undefined) => scope.admin || (Boolean(companyId) && scope.companyId === companyId);
