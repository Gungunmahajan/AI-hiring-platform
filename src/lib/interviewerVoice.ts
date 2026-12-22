// The interviewer's voice: tries the server voice (natural, optional) and falls back to the browser voice, so the room is never silent.
import { speak as browserSpeak, stopSpeaking } from "./proctor";

type Opts = { volume?: number; onProgress?: (spoken: string) => void; onStart?: () => void };

let session: { id: string; token: () => string | null } | null = null;
let serverOff = false; // set when the server has no voice (501)
let current: HTMLAudioElement | null = null;
let runId = 0;
const cache = new Map<string, Blob>();

// The Tavus video interviewer, when connected: it speaks (with lip-sync) instead of the audio below.
type Avatar = { ready: () => boolean; say: (s: { text: string; onEnd?: () => void; onStart?: () => void; onProgress?: (spoken: string) => void }) => void; stop: () => void; resume?: () => void };
let avatar: Avatar | null = null;
export function setAvatarVoice(a: Avatar | null) {
  avatar = a;
}

// Chrome can refuse to play sound until the page is clicked. Then the room shows a "tap to hear" button (see RoomClient).
let blockedCb: ((blocked: boolean) => void) | null = null;
export function onSoundBlocked(cb: ((blocked: boolean) => void) | null) {
  blockedCb = cb;
}
/** Called from a click: plays whatever is waiting. */
export function resumeSound() {
  avatar?.resume?.();
  if (current) current.play().then(() => blockedCb?.(false)).catch(() => {});
}

export function setVoiceSession(s: { id: string; token: () => string | null } | null) {
  session = s;
}

export function stopVoice() {
  runId++;
  avatar?.stop();
  if (current) {
    current.onended = null;
    current.pause();
    current = null;
  }
  stopSpeaking();
}

async function fetchAudio(text: string): Promise<Blob | null> {
  if (!session || serverOff) return null;
  const hit = cache.get(text);
  if (hit) return hit;
  try {
    const ctl = new AbortController();
    const to = window.setTimeout(() => ctl.abort(), 9000); // too slow → browser voice instead of waiting in silence
    const r = await fetch(`/api/interviews/${session.id}/tts`, {
      signal: ctl.signal,
      method: "POST",
      headers: { "Content-Type": "application/json", "x-session-token": session.token() ?? "" },
      body: JSON.stringify({ text }),
    });
    window.clearTimeout(to);
    if (r.status === 501) serverOff = true;
    if (!r.ok) return null;
    const blob = await r.blob();
    if (cache.size > 30) cache.clear();
    cache.set(text, blob);
    return blob;
  } catch {
    return null;
  }
}

export function reportSoundBlocked(b: boolean) {
  blockedCb?.(b);
}

export function speakNatural(text: string, onEnd?: () => void, opts: Opts = {}) {
  stopVoice();
  if (avatar?.ready()) {
    avatar.say({ text, onEnd, onStart: opts.onStart, onProgress: opts.onProgress });
    return;
  }
  speakPlain(text, onEnd, opts);
}

/** The normal voice (server voice, else the browser's), without the avatar. The 3D interviewer falls back to this. */
export function speakPlain(text: string, onEnd?: () => void, opts: Opts = {}) {
  const mine = runId;
  void (async () => {
    const blob = await fetchAudio(text);
    if (mine !== runId) return;
    if (!blob) return browserSpeak(text, onEnd, opts);

    const audio = new Audio(URL.createObjectURL(blob));
    audio.volume = opts.volume ?? 1;
    current = audio;
    const words = text.split(" ");
    const tick = window.setInterval(() => {
      if (!audio.duration || !isFinite(audio.duration)) return;
      const n = Math.max(1, Math.ceil(words.length * Math.min(1, (audio.currentTime / audio.duration) * 1.05)));
      opts.onProgress?.(words.slice(0, n).join(" "));
    }, 120);
    const fallback = () => {
      window.clearInterval(tick);
      if (current === audio) current = null;
      if (mine === runId) browserSpeak(text, onEnd, opts);
    };
    audio.onplaying = () => opts.onStart?.();
    audio.onended = () => {
      window.clearInterval(tick);
      URL.revokeObjectURL(audio.src);
      if (current === audio) current = null;
      opts.onProgress?.(text);
      if (mine === runId) onEnd?.();
    };
    audio.onerror = fallback;
    audio.play().then(() => blockedCb?.(false), (e: unknown) => {
      if ((e as { name?: string })?.name === "NotAllowedError") {
        // not a broken voice: the browser wants a click first. Keep the audio and play it as soon as the candidate taps.
        blockedCb?.(true);
        const go = () => audio.play().then(() => blockedCb?.(false)).catch(fallback);
        window.addEventListener("pointerdown", go, { once: true });
        window.addEventListener("keydown", go, { once: true });
      } else fallback();
    });
  })();
}
