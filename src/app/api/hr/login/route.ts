import { cookies } from "next/headers";
import { HR_COOKIE, makeHrSession } from "@/lib/hrAuth";
import { InterviewServiceError, clientIp, serviceFetch, serviceMessage } from "@/lib/interviewService";
import { json } from "@/lib/interviewServer";
import { clearFailures, recordFailure, throttled } from "@/lib/adminAuth";

type Account = { id: string; company: { id: string } };

// POST /api/hr/login { email, password }
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Bad request." }, 400);
  const ip = clientIp(request) ?? "unknown";
  const now = Date.now();
  if (throttled(ip, now)) return json({ error: "Too many attempts. Try again in a few minutes." }, 429);
  const b = (await request.json().catch(() => ({}))) as { email?: unknown; password?: unknown };
  if (typeof b.email !== "string" || typeof b.password !== "string") return json({ error: "Enter your email and password." }, 400);
  try {
    const r = await serviceFetch<Account>("POST", "/api/hr/accounts/login", { email: b.email.trim(), password: b.password });
    if (!r.ok) {
      recordFailure(ip, now);
      return json({ error: r.status === 401 ? "Wrong email or password." : serviceMessage(r.data, "Could not sign in.") }, r.status === 401 ? 401 : 400);
    }
    clearFailures(ip);
    const s = makeHrSession({ userId: r.data.id, companyId: r.data.company.id }, now);
    (await cookies()).set(HR_COOKIE, s.value, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: s.maxAge });
    return json({ ok: true });
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: "The service is unavailable. Try again shortly." }, 503);
    throw e;
  }
}
