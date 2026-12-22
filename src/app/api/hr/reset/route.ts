import { clientIp, serviceFetch, serviceMessage } from "@/lib/interviewService";
import { json } from "@/lib/interviewServer";
import { recordFailure, throttled } from "@/lib/adminAuth";

// POST /api/hr/reset { token, password } → sets a new password
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Bad request." }, 400);
  const ip = clientIp(request) ?? "unknown";
  const now = Date.now();
  if (throttled(ip, now)) return json({ error: "Too many attempts. Try again in a few minutes." }, 429);
  const b = (await request.json().catch(() => ({}))) as { token?: unknown; password?: unknown };
  if (typeof b.token !== "string" || typeof b.password !== "string") return json({ error: "Bad request." }, 400);
  if (b.password.length < 8) return json({ error: "Password must be at least 8 characters." }, 400);
  const r = await serviceFetch("POST", "/api/hr/accounts/reset", { token: b.token, password: b.password }).catch(() => null);
  if (!r) return json({ error: "The service is unavailable. Try again shortly." }, 503);
  if (!r.ok) {
    recordFailure(ip, now);
    return json({ error: serviceMessage(r.data as { detail?: unknown }, "This reset link is invalid or has expired.") }, 400);
  }
  return json({ ok: true });
}
