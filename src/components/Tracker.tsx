"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

// Counts page views and clicks on the public site for the HR dashboard. It never reads what people type (no names, emails
// or resumes), only which page, which button label and where the visit came from.
const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
function ids() {
  let v = localStorage.getItem("ar_vid");
  if (!v) localStorage.setItem("ar_vid", (v = rand()));
  let s = sessionStorage.getItem("ar_sid");
  if (!s) sessionStorage.setItem("ar_sid", (s = rand()));
  return { visitor_id: v, session_id: s };
}
function source() {
  const u = new URLSearchParams(location.search).get("utm_source");
  if (u) return u;
  try {
    const h = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
    return h && h !== location.hostname ? h : sessionStorage.getItem("ar_src") || "direct";
  } catch {
    return "direct";
  }
}
function send(body: Record<string, unknown>) {
  try {
    const data = JSON.stringify({ ...ids(), source: sessionStorage.getItem("ar_src") ?? "direct", language: navigator.language, screen: `${screen.width}x${screen.height}`, ...body });
    if (!navigator.sendBeacon?.("/api/track", new Blob([data], { type: "application/json" }))) fetch("/api/track", { method: "POST", body: data, headers: { "Content-Type": "application/json" }, keepalive: true });
  } catch {
    /* ignore */
  }
}
const skip = (p: string) => p.startsWith("/hr") || p.startsWith("/interview/room") || p.startsWith("/api");

export function Tracker() {
  const path = usePathname();

  useEffect(() => {
    if (skip(path)) return;
    if (!sessionStorage.getItem("ar_src")) sessionStorage.setItem("ar_src", source());
    send({ kind: "pageview", path, referrer: document.referrer.slice(0, 300) });
  }, [path]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const p = location.pathname;
      if (skip(p)) return;
      const el = (e.target as Element | null)?.closest?.("button, a, [data-track]") as HTMLElement | null;
      if (!el) return;
      const label = (el.getAttribute("data-track") || el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80);
      if (!label) return;
      // the job form's Submit (only fires when it is enabled): one "apply" event, labelled with the role
      const form = el.closest("form");
      const pos = form?.querySelector<HTMLInputElement>('input[name="position"]');
      if (form && pos && el.getAttribute("type") === "submit") {
        const own = form.querySelector<HTMLInputElement>('input[name="job_title"]')?.value;
        send({ kind: "apply", path: p, target: (own || pos.value || "Custom role").slice(0, 80) });
        return;
      }
      const dialog = el.closest('[role="dialog"]')?.getAttribute("aria-label")?.replace(/^Apply for /, "");
      if (dialog && /^Submit/i.test(label)) send({ kind: "apply", path: p, target: dialog });
      else send({ kind: "click", path: p, target: label });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
