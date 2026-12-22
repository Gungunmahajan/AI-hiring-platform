import { clientIp, serviceFetch } from "@/lib/interviewService";
import { json } from "@/lib/interviewServer";
import { recordFailure, throttled } from "@/lib/adminAuth";

// POST /api/hr/forgot { email } → emails a reset link (always answers the same, so emails can't be probed)
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Bad request." }, 400);
  const ip = clientIp(request) ?? "unknown";
  const now = Date.now();
  if (throttled(ip, now)) return json({ error: "Too many attempts. Try again in a few minutes." }, 429);
  recordFailure(ip, now); // each request counts towards the per-IP limit
  const b = (await request.json().catch(() => ({}))) as { email?: unknown };
  const email = typeof b.email === "string" ? b.email.trim() : "";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Enter a valid email." }, 400);
  await serviceFetch("POST", "/api/hr/accounts/forgot", { email }).catch(() => null);
  return json({ ok: true });
}
