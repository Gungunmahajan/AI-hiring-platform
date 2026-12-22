"use client";
// The 3D interviewer (TalkingHead, runs in the browser, no paid service): she faces the candidate, her lips follow the voice,
// and she says only the text the room gives her. Same handle as the Tavus interviewer, so the rest of the room does not change.
import { reportSoundBlocked, speakPlain } from "./interviewerVoice";
import type { AvatarHandle } from "./tavusClient";

type Say = { text: string; onEnd?: () => void; onStart?: () => void; onProgress?: (spoken: string) => void };
export type Speech = { audio: string; words: string[]; wtimes: number[]; wdurations: number[] };
export type HeadAvatar = { el: HTMLDivElement; handle: AvatarHandle & { resume: () => void; prefetch: (text: string) => void; has: (text: string) => boolean } };

type Anim = { name?: string; alt?: unknown[]; idle?: Record<string, unknown>; speaking?: Record<string, unknown> };
/** She sits straight and looks at the camera: no wandering eyes, no head turning, no changing stance. */
function holdStill(head: { animMoods?: Record<string, { anims?: Anim[] }>; animTemplateEyes?: Anim }) {
  const still = { delay: [200, 5000], dt: [200, [2000, 5000]], vs: { headMove: [0], eyesRotateY: [0], eyesRotateX: [0.05], eyeContact: [1] } };
  if (head.animTemplateEyes) {
    head.animTemplateEyes.idle = { alt: [still] };
    head.animTemplateEyes.speaking = { alt: [still] };
  }
  const none = { bodyRotateX: [0], bodyRotateY: [0], bodyRotateZ: [0] };
  for (const mood of Object.values(head.animMoods ?? {})) {
    for (const a of mood.anims ?? []) {
      if (a.name === "head") {
        a.idle = { delay: [0, 1000], dt: [[200, 5000]], vs: none };
        a.speaking = { dt: [[0, 1000, 0]], vs: none };
      } else if (a.name === "pose") a.alt = [{ delay: [5000, 30000], vs: { pose: ["straight"] } }];
    }
  }
}

const HIDDEN = "position:fixed;left:-10000px;top:0;width:720px;height:540px";
/** Show the canvas inside `host` (the interviewer's card), or park it off-screen again with `host = null`. */
export function placeHead(el: HTMLElement, host: HTMLElement | null) {
  el.style.cssText = host ? "position:absolute;inset:0;width:100%;height:100%" : HIDDEN;
  (host ?? document.body).appendChild(el);
}

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
/** The lip-sync only understands plain letters: "50%", "&" or "(CRM)" must become words it knows, or the mouth stops moving. */
function lipWord(w: string): string {
  const t = w.trim();
  if (t === "&") return "and";
  if (t === "%") return "percent";
  const digits = t.replace(/[^\d]/g, "");
  const letters = t.replace(/[^\p{L}']/gu, "");
  if (digits && !letters) {
    const n = Number(digits);
    return n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "") : "number";
  }
  return letters || "um";
}

/** Her voice for a line is made on the server (can take 3-17 s). Ask for it early and keep it, so the line starts at once when it is needed. */
export const speeches = new Map<string, Promise<Speech>>();
export function getSpeech(interviewId: string, token: () => string | null, text: string, urgent = false): Promise<Speech> {
  const hit = speeches.get(text);
  if (hit) return hit;
  const p = (async () => {
    const ctl = new AbortController();
    const to = window.setTimeout(() => ctl.abort(), 32000);
    try {
      const r = await fetch(`/api/interviews/${interviewId}/speech`, { signal: ctl.signal, method: "POST", headers: { "Content-Type": "application/json", "x-session-token": token() ?? "" }, body: JSON.stringify({ text, urgent }) });
      if (!r.ok) throw new Error("speech");
      return (await r.json()) as Speech;
    } finally {
      window.clearTimeout(to);
    }
  })();
  p.catch(() => speeches.delete(text)); // a failed line is asked for again next time
  if (speeches.size > 40) speeches.clear();
  speeches.set(text, p);
  return p;
}

export async function createHead(interviewId: string, token: () => string | null): Promise<HeadAvatar> {
  const { TalkingHead } = await import("@met4citizen/talkinghead");
  // The canvas needs a real size while it loads, so it starts off-screen; the room moves it into the interviewer's card.
  const el = document.createElement("div");
  el.style.cssText = HIDDEN;
  document.body.appendChild(el);

  const head = new TalkingHead(el, {
    lipsyncModules: ["en"],
    cameraView: "head",
    cameraDistance: 0.35,
    cameraY: 0.02,
    cameraRotateEnable: false,
    cameraPanEnable: false,
    cameraZoomEnable: false,
    avatarIdleHeadMove: 0,
    avatarSpeakingHeadMove: 0,
    avatarIdleEyeContact: 1,
    avatarSpeakingEyeContact: 1,
    modelFPS: 30,
  }) as unknown as {
    animMoods?: Record<string, { anims?: Anim[] }>;
    animTemplateEyes?: Anim;
    audioCtx: AudioContext;
    showAvatar: (a: Record<string, unknown>) => Promise<void>;
    isSpeaking: boolean;
    speakAudio: (a: Record<string, unknown>, o?: Record<string, unknown>) => void;
    stopSpeaking: () => void;
    stop: () => void;
    dispose?: () => void;
  };
  holdStill(head);
  await head.showAvatar({ url: "/avatars/brunette.glb", body: "F", avatarMood: "neutral", lipsyncLang: "en" });

  let run = 0;
  let timers: number[] = [];
  let ready = true;
  const clear = () => {
    timers.forEach((t) => window.clearTimeout(t));
    timers = [];
  };

  const handle: HeadAvatar["handle"] = {
    ready: () => ready,
    prefetch: (text: string) => void getSpeech(interviewId, token, text).catch(() => {}),
    has: (text: string) => speeches.has(text),
    say: ({ text, onEnd, onStart, onProgress }: Say) => {
      const mine = ++run;
      clear();
      head.stopSpeaking();
      void (async () => {
        try {
          // already made while the candidate was reading, when it was prefetched. If it is not ready in 7 s she starts with the normal voice, so she is never silent.
          const s = await Promise.race([getSpeech(interviewId, token, text), new Promise<never>((_, rej) => window.setTimeout(() => rej(new Error("slow")), 7000))]);
          if (mine !== run) return;
          // resume() can wait forever until the page is clicked: do not wait for it, show "tap to hear" instead
          void head.audioCtx.resume().catch(() => {});
          await new Promise((res) => setTimeout(res, 120));
          reportSoundBlocked(head.audioCtx.state !== "running");
          const bin = Uint8Array.from(atob(s.audio), (c) => c.charCodeAt(0));
          const buf = await head.audioCtx.decodeAudioData(bin.buffer);
          if (mine !== run) return;
          const start = () => head.speakAudio({ audio: buf, words: s.words.map(lipWord), wtimes: s.wtimes, wdurations: s.wdurations }, { lipsyncLang: "en" });
          start();
          // if the mouth did not start (the avatar can be stuck from the previous line), reset it and start again once
          timers.push(window.setTimeout(() => {
            if (mine === run && !head.isSpeaking) {
              head.stopSpeaking();
              start();
            }
          }, 700));
          onStart?.();
          // captions: each word appears as it is spoken
          s.words.forEach((_, i) => timers.push(window.setTimeout(() => mine === run && onProgress?.(s.words.slice(0, i + 1).join(" ")), s.wtimes[i])));
          timers.push(window.setTimeout(() => {
            if (mine !== run) return;
            onProgress?.(text);
            onEnd?.();
          }, buf.duration * 1000 + 350));
        } catch (e) {
          console.warn("[3D interviewer] speech failed, using the normal voice:", e);
          // her voice could not be made in time: the normal voice says the same text, so the interview never stalls
          if (mine === run) speakPlain(text, onEnd, { onStart, onProgress });
        }
      })();
    },
    stop: () => {
      run++;
      clear();
      head.stopSpeaking();
    },
    resume: () => void head.audioCtx.resume().catch(() => {}),
    leave: async () => {
      ready = false;
      run++;
      clear();
      try {
        head.stop();
        head.dispose?.();
      } catch {
        /* already gone */
      }
      el.remove();
    },
  };
  return { el, handle };
}
