"use client";

import { useEffect } from "react";

const DWELL = 10_000; // ms on a normal slide before gliding to the next
const GLIDE = 2200; // ms for the glide between slides (slow and smooth)
const PIN_MS = 9_000; // ms to walk through the pinned "how it works" steps (about 2 s a step: quick)
const HOW_SLIDE = 1;

// Moves down the page by itself, slowly, so the visitor never has to scroll. On the pinned "how it works" slide it keeps
// scrolling, and the steps follow. Any scroll, touch, click or key press by the visitor stops it for good.
export function AutoScroll({ count }: { count: number }) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const slides = () => [...document.querySelectorAll<HTMLElement>("[data-slide]")];
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let at = 0;
    let stopped = false;

    const glide = (to: number, ms: number, linear: boolean, done: () => void) => {
      const from = window.scrollY;
      const t0 = performance.now();
      const ease = (p: number) => (linear ? p : p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
      const step = (t: number) => {
        const p = Math.min(1, (t - t0) / ms);
        window.scrollTo(0, from + (to - from) * ease(p));
        if (p < 1) raf = requestAnimationFrame(step);
        else done();
      };
      raf = requestAnimationFrame(step);
    };
    const wait = () => {
      clearTimeout(timer);
      if (stopped || at >= count - 1) return;
      timer = setTimeout(next, at === 0 ? DWELL + 1500 : DWELL);
    };
    const arrive = () => {
      if (at !== HOW_SLIDE) return wait();
      // pinned slide: keep scrolling through its whole height so every step gets its turn
      timer = setTimeout(() => {
        const el = slides()[at];
        if (!el || stopped) return;
        glide(el.getBoundingClientRect().bottom + window.scrollY - window.innerHeight, PIN_MS, true, wait);
      }, 1500);
    };
    const next = () => {
      if (stopped || at >= count - 1) return;
      const el = slides()[at + 1];
      if (!el) return;
      glide(el.getBoundingClientRect().top + window.scrollY - 72, GLIDE, false, () => {
        at += 1;
        arrive();
      });
    };
    const stop = () => {
      stopped = true;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };

    const evs = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    evs.forEach((e) => window.addEventListener(e, stop, { passive: true, once: true }));
    wait();
    return () => {
      stop();
      evs.forEach((e) => window.removeEventListener(e, stop));
    };
  }, [count]);
  return null;
}
