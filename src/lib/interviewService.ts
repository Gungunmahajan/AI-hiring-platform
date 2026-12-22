// Server-only client for the Python interview service (interview-service/: FastAPI + PostgreSQL).
// It owns scheduling, bookings, join links, email, reminders and LiveKit tokens. Configure in .env.local:
//   INTERVIEW_SERVICE_URL=http://127.0.0.1:8100
//   INTERVIEW_SERVICE_KEY=<same value as INTERNAL_API_KEY in interview-service/.env>
// Browsers never call the service directly and never see this key.

export class InterviewServiceError extends Error {}

export type ServiceResult<T> = { ok: boolean; status: number; data: T & { detail?: string; code?: string } };

function serviceConfig() {
  const url = process.env.INTERVIEW_SERVICE_URL;
  const key = process.env.INTERVIEW_SERVICE_KEY;
  return url && key ? { url: url.replace(/\/$/, ""), key } : null;
}

export const interviewServiceEnabled = () => serviceConfig() !== null;

/** Calls the service. Throws InterviewServiceError only when it is unconfigured or unreachable; HTTP errors are returned. */
export async function serviceFetch<T = Record<string, unknown>>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  timeoutMs = 20_000,
): Promise<ServiceResult<T>> {
  const cfg = serviceConfig();
  if (!cfg) throw new InterviewServiceError("The interview service is not configured (INTERVIEW_SERVICE_URL / INTERVIEW_SERVICE_KEY).");
  let res: Response;
  try {
    res = await fetch(cfg.url + path, {
      method,
      headers: { "X-Internal-Key": cfg.key, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    console.error(`[interview-service] unreachable: ${method} ${path}`, e);
    throw new InterviewServiceError("The interview service is unreachable.");
  }
  const data = (await res.json().catch(() => ({}))) as ServiceResult<T>["data"];
  if (res.status >= 500) console.error(`[interview-service] ${method} ${path} → ${res.status}`, data?.detail);
  return { ok: res.ok, status: res.status, data };
}

/** FastAPI puts messages in `detail` (a string, or a list for 422 validation errors). */
export function serviceMessage(data: { detail?: unknown }, fallback: string): string {
  if (typeof data?.detail === "string") return data.detail;
  if (Array.isArray(data?.detail)) {
    const first = data.detail[0] as { loc?: string[]; msg?: string } | undefined;
    const field = first?.loc?.at(-1);
    if (field === "email") return "Please enter a valid email address.";
    if (first?.msg) return `${field ? `${field}: ` : ""}${first.msg}`;
  }
  return fallback;
}

/** Client IP for security logs (first X-Forwarded-For hop when behind a proxy). */
export function clientIp(request: Request): string | undefined {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || undefined;
}
