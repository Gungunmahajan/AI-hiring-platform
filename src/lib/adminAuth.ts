// Recruiter/admin sign-in for the availability dashboard. There is no user system in this app, so access is one shared
// password (ADMIN_PASSWORD in .env.local). A successful login sets an HMAC-signed, httpOnly, SameSite=Strict cookie.
// Every /api/admin/* route re-checks it on the server; the Python service is only ever called server-to-server.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "admin_session";
const SESSION_HOURS = 12;

const secret = () => process.env.ADMIN_SESSION_SECRET || `${process.env.ADMIN_PASSWORD ?? ""}|${process.env.INTERVIEW_SERVICE_KEY ?? ""}`;
const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

export const adminConfigured = () => Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 8);

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function passwordMatches(input: string) {
  const expected = process.env.ADMIN_PASSWORD ?? "";
  // compare fixed-length digests so the length of the password is not leaked
  return adminConfigured() && safeEqual(sign(`pw:${input}`), sign(`pw:${expected}`));
}

export function makeSession(now: number) {
  const exp = now + SESSION_HOURS * 3600_000;
  return { value: `${exp}.${sign(`session:${exp}`)}`, maxAge: SESSION_HOURS * 3600 };
}

export function validSession(value: string | undefined, now: number) {
  if (!value || !adminConfigured()) return false;
  const [exp, sig] = value.split(".");
  return Boolean(exp && sig && Number(exp) > now && safeEqual(sig, sign(`session:${exp}`)));
}

/** Returns a 401 Response when the caller isn't a signed-in HR user or platform admin, otherwise null. */
export async function requireAdmin(): Promise<Response | null> {
  const { hrScope } = await import("./hrAuth");
  if (await hrScope()) return null;
  return Response.json({ error: "Please sign in." }, { status: 401, headers: { "Cache-Control": "no-store" } });
}

// naive in-memory throttle: 8 failed attempts per IP per 10 minutes (per server instance)
const fails = new Map<string, { n: number; reset: number }>();
export function throttled(ip: string, now: number) {
  const f = fails.get(ip);
  return Boolean(f && f.reset > now && f.n >= 8);
}
export function recordFailure(ip: string, now: number) {
  const f = fails.get(ip);
  if (!f || f.reset <= now) fails.set(ip, { n: 1, reset: now + 600_000 });
  else f.n += 1;
}
export function clearFailures(ip: string) {
  fails.delete(ip);
}
