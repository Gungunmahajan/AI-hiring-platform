import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminConfigured, clearFailures, makeSession, passwordMatches, recordFailure, throttled } from "@/lib/adminAuth";
import { clientIp } from "@/lib/interviewService";
import { json } from "@/lib/interviewServer";

export async function POST(request: Request) {
  if (!adminConfigured()) return json({ error: "Recruiter sign-in is not configured. Set ADMIN_PASSWORD (at least 8 characters) in .env.local." }, 503);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Bad request." }, 400);
  const ip = clientIp(request) ?? "unknown";
  const now = Date.now();
  if (throttled(ip, now)) return json({ error: "Too many attempts. Try again in a few minutes." }, 429);
  const body = (await request.json().catch(() => ({}))) as { password?: unknown };
  if (typeof body.password !== "string" || !passwordMatches(body.password)) {
    recordFailure(ip, now);
    return json({ error: "Incorrect password." }, 401);
  }
  clearFailures(ip);
  const s = makeSession(now);
  (await cookies()).set(ADMIN_COOKIE, s.value, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: s.maxAge });
  return json({ ok: true });
}
