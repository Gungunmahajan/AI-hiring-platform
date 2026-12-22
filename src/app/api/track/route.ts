import crypto from "node:crypto";
import { clientIp, serviceFetch } from "@/lib/interviewService";

// POST /api/track → page views and clicks from the public site, passed to the interview service (analytics table).
// No name, email or raw IP is stored: only a random visitor id and a salted hash of the IP (to count unique visitors).
const hits = new Map<string, { n: number; at: number }>();

function parseUa(ua: string) {
  const device = /ipad|tablet/i.test(ua) ? "tablet" : /mobi|android|iphone/i.test(ua) ? "mobile" : "desktop";
  const browser = /edg\//i.test(ua) ? "Edge" : /opr\/|opera/i.test(ua) ? "Opera" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "Other";
  const os = /windows/i.test(ua) ? "Windows" : /android/i.test(ua) ? "Android" : /iphone|ipad|ios/i.test(ua) ? "iOS" : /mac os/i.test(ua) ? "macOS" : /linux/i.test(ua) ? "Linux" : "Other";
  return { device, browser, os };
}

const clip = (v: unknown, n: number) => (typeof v === "string" && v ? v.slice(0, n) : undefined);

export async function POST(request: Request) {
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return new Response(null, { status: 204 });
  const ip = clientIp(request) ?? "unknown";
  const now = Date.now();
  const h = hits.get(ip);
  if (h && now - h.at < 60_000) {
    if (++h.n > 120) return new Response(null, { status: 429 }); // at most 120 events a minute per visitor
  } else hits.set(ip, { n: 1, at: now });
  if (hits.size > 5000) hits.clear();

  const kind = b.kind === "click" || b.kind === "apply" ? b.kind : "pageview";
  const path = clip(b.path, 300);
  const visitor = clip(b.visitor_id, 40);
  const session = clip(b.session_id, 40);
  if (!path || !visitor || !session || visitor.length < 8 || session.length < 8 || path.startsWith("/hr") || path.startsWith("/interview/room")) return new Response(null, { status: 204 });

  const ua = parseUa(request.headers.get("user-agent") ?? "");
  const salt = process.env.INTERVIEW_SERVICE_KEY ?? "salt";
  try {
    await serviceFetch("POST", "/api/analytics/track", {
      visitor_id: visitor,
      session_id: session,
      kind,
      path,
      target: clip(b.target, 160),
      source: clip(b.source, 80) ?? "direct",
      referrer: clip(b.referrer, 300),
      ...ua,
      language: clip(b.language, 16),
      screen: clip(b.screen, 16),
      ip_hash: crypto.createHash("sha256").update(ip + salt).digest("hex").slice(0, 16),
    });
  } catch {
    /* analytics must never break the site */
  }
  return new Response(null, { status: 204 });
}
