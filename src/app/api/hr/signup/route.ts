import { cookies } from "next/headers";
import { HR_COOKIE, makeHrSession } from "@/lib/hrAuth";
import { InterviewServiceError, clientIp, serviceFetch, serviceMessage } from "@/lib/interviewService";
import { json } from "@/lib/interviewServer";
import { clearFailures, recordFailure, throttled } from "@/lib/adminAuth";

type Account = { id: string; name: string; email: string; company: { id: string; name: string } };

// POST /api/hr/signup → creates the company + its first HR user and signs them in
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Bad request." }, 400);
  const ip = clientIp(request) ?? "unknown";
  const now = Date.now();
  if (throttled(ip, now)) return json({ error: "Too many attempts. Try again in a few minutes." }, 429);
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const str = (k: string) => (typeof b[k] === "string" ? (b[k] as string).trim() : "");
  const [name, email, password, company] = [str("name"), str("email"), typeof b.password === "string" ? b.password : "", str("company")];
  if (name.length < 2) return json({ error: "Enter your name." }, 400);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Enter a valid work email." }, 400);
  if (password.length < 8) return json({ error: "Password must be at least 8 characters." }, 400);
  if (company.length < 2) return json({ error: "Enter your company name." }, 400);
  recordFailure(ip, now); // counts every signup attempt per IP; cleared on success
  try {
    const r = await serviceFetch<Account>("POST", "/api/hr/accounts/signup", { name, email, password, company, website: str("website") || null, size: str("size") || null });
    if (!r.ok) return json({ error: serviceMessage(r.data, "Could not create your account.") }, r.status === 409 ? 409 : r.status >= 500 ? 502 : 400);
    clearFailures(ip);
    const s = makeHrSession({ userId: r.data.id, companyId: r.data.company.id }, now);
    (await cookies()).set(HR_COOKIE, s.value, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: s.maxAge });
    return json({ ok: true, company: r.data.company.name });
  } catch (e) {
    if (e instanceof InterviewServiceError) return json({ error: "The service is unavailable. Try again shortly." }, 503);
    throw e;
  }
}
