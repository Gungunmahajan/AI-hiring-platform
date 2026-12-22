// Secure application reference: a signed, expiring token that stands for one application record.
// The scheduling page is opened with it (/interview/schedule/<ref>); everything else (who the candidate is, which job,
// the screening result) is read from the stored application, never from the URL.
//
//   APPLICATION_TOKEN_SECRET  required in production (>= 32 chars). In development it falls back to a value
//                             derived from INTERVIEW_SERVICE_KEY so nothing extra has to be configured.
import { createHmac, timingSafeEqual } from "node:crypto";

const TTL_MS = 14 * 24 * 60 * 60 * 1000; // links stay valid for 14 days

function secret(): string {
  const s = process.env.APPLICATION_TOKEN_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("APPLICATION_TOKEN_SECRET (min 32 chars) is not set.");
  const k = process.env.INTERVIEW_SERVICE_KEY;
  if (!k) throw new Error("Set APPLICATION_TOKEN_SECRET (or INTERVIEW_SERVICE_KEY in development).");
  return `application-ref:${k}`;
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const mac = (payload: string) => createHmac("sha256", secret()).update(payload).digest();

export function signApplicationRef(applicationId: string, now = Date.now()): string {
  const payload = b64(`${applicationId}.${now + TTL_MS}`);
  return `${payload}.${b64(mac(payload))}`;
}

/** The application id inside a valid, unexpired reference, or null. */
export function verifyApplicationRef(ref: string, now = Date.now()): string | null {
  const [payload, sig, extra] = ref.split(".");
  if (!payload || !sig || extra !== undefined || ref.length > 200) return null;
  const given = Buffer.from(sig, "base64url");
  const expected = mac(payload);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const [id, exp] = Buffer.from(payload, "base64url").toString().split(".");
  if (!/^[0-9a-f]{32}$/.test(id ?? "") || !(Number(exp) > now)) return null;
  return id;
}
