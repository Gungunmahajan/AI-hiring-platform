// Browser-side proctoring checks for the AI interview room.
// Note: browsers do not let a web page list installed extensions. We detect extensions that
// touch the page (inject DOM, scripts, iframes, shadow roots, marker attributes) — which is
// what AI-assistant, autocomplete and translator extensions must do to help a candidate.

const VIRTUAL_CAM = /(obs|virtual|manycam|xsplit|snap camera|droidcam|e2esoft|camtwist|splitcam|youcam|mmhmm|vcam|nvidia broadcast|iriun|epoccam)/i;

const EXT_URL = /(chrome|moz|safari-web|ms-browser)-extension:\/\//i;
const EXT_ATTRS = ["data-gr-ext-installed", "data-new-gr-c-s-check-loaded", "data-lt-installed", "data-darkreader-mode", "data-dashlane-rid", "data-lastpass-icon-root"];
const OWN_TAGS = new Set<string>(["nextjs-portal"]);

export type CheckResult = { ok: boolean; detail?: string };

export function isVirtualCamera(label: string) {
  return VIRTUAL_CAM.test(label);
}

function describe(el: Element) {
  const id = el.id ? `#${el.id}` : "";
  return `<${el.tagName.toLowerCase()}${id}>`;
}

/** Scans the page for traces left by browser extensions. Returns human-readable findings. */
export function scanForExtensions(root: Document = document): string[] {
  const found = new Set<string>();
  const html = root.documentElement;
  const body = root.body;
  for (const a of EXT_ATTRS) if (html.hasAttribute(a) || body?.hasAttribute(a)) found.add(`marker attribute ${a}`);

  const walk = (scope: Document | ShadowRoot | Element) => {
    scope.querySelectorAll("*").forEach((el) => {
      const tag = el.tagName.toLowerCase();
      for (const attr of ["src", "href", "data", "style"]) {
        const v = el.getAttribute(attr);
        if (v && EXT_URL.test(v)) found.add(`${describe(el)} loads ${v.slice(0, 60)}`);
      }
      // Custom elements we didn't create (Grammarly, DeepL, Monica, Sider, … all inject these)
      if (tag.includes("-") && !OWN_TAGS.has(tag) && !tag.startsWith("next")) found.add(`injected element <${tag}>`);
      for (const a of EXT_ATTRS) if (el.hasAttribute(a)) found.add(`marker attribute ${a}`);
      if (el.shadowRoot) walk(el.shadowRoot);
    });
  };
  walk(root);

  // Direct children of <html>/<body> that React didn't render (extensions append floating widgets here)
  Array.from(html.children).forEach((el) => {
    if (!["HEAD", "BODY"].includes(el.tagName)) found.add(`foreign node ${describe(el)} attached to <html>`);
  });
  Array.from(body?.children ?? []).forEach((el) => {
    const tag = el.tagName.toLowerCase();
    if (el.hasAttribute("data-candora") || ["script", "noscript", "link", "style", "template"].includes(tag) || tag.startsWith("next")) return;
    // React/Next keep previous routes mounted but hidden (Activity) — not an injection.
    const h = el as HTMLElement;
    if (h.hidden || getComputedStyle(h).display === "none") return;
    found.add(`foreign node ${describe(el)} attached to <body>`);
  });

  // Scripts/stylesheets from extension origins
  performance.getEntriesByType("resource").forEach((r) => {
    if (EXT_URL.test(r.name)) found.add(`resource ${r.name.slice(0, 70)}`);
  });
  return [...found];
}

/** Heuristic: docked devtools shrink the viewport relative to the window. */
const ZOOM_LEVELS = [0.5, 0.67, 0.75, 0.8, 0.9, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

export function devtoolsLikelyOpen() {
  if (document.fullscreenElement) return false; // in fullscreen the comparison is meaningless
  const { outerWidth: ow, innerWidth: iw, outerHeight: oh, innerHeight: ih } = window;
  const dw = ow - iw;
  const dh = oh - ih;
  if (dw < -2 || dh < -2) return false; // embedded / emulated viewport: can't judge
  // Browser zoom scales inner size by the same factor in both axes — not devtools.
  const rw = ow / Math.max(iw, 1);
  if (ZOOM_LEVELS.some((z) => Math.abs(rw - z) < 0.015)) return false;
  const sideDock = dw > 200 && dh < 220; // devtools docked left/right
  const bottomDock = dh > 300 && dw < 40; // devtools docked bottom (toolbars are ~80–150px)
  return sideDock || bottomDock;
}

export async function screenIsExtended(): Promise<boolean | null> {
  const s = window.screen as Screen & { isExtended?: boolean };
  return typeof s.isExtended === "boolean" ? s.isExtended : null;
}

export function browserCheck(): CheckResult {
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(ua);
  const supported = /Chrome\/|Edg\/|Firefox\//.test(ua);
  if (mobile) return { ok: false, detail: "Use a laptop or desktop computer, not a phone or tablet." };
  if (!supported) return { ok: false, detail: "Use Google Chrome, Microsoft Edge or Firefox." };
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, detail: "This browser can't access the camera." };
  return { ok: true, detail: /Edg\//.test(ua) ? "Microsoft Edge" : /Firefox\//.test(ua) ? "Firefox" : "Google Chrome" };
}

/** Average frame brightness 0–255; very low = camera covered / lights off. */
export function frameBrightness(video: HTMLVideoElement, canvas: HTMLCanvasElement): number | null {
  if (!video.videoWidth) return null;
  const w = (canvas.width = 64);
  const h = (canvas.height = 48);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
  return sum / (w * h);
}

type FaceDetectorLike = { detect: (src: CanvasImageSource) => Promise<unknown[]> };

/** Chrome's experimental Shape Detection API. Returns null when unsupported. */
export function makeFaceDetector(): FaceDetectorLike | null {
  const FD = (window as unknown as { FaceDetector?: new (o: object) => FaceDetectorLike }).FaceDetector;
  try {
    return FD ? new FD({ fastMode: true, maxDetectedFaces: 3 }) : null;
  } catch {
    return null;
  }
}

export type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

export function makeRecognizer(): SpeechRecognitionLike | null {
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
  const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!SR) return null;
  const r = new SR();
  r.continuous = true;
  r.interimResults = true;
  r.lang = "en-IN";
  return r;
}

let speakRun = 0;
let keepAlive = 0;

function pickVoice(localOnly = false): SpeechSynthesisVoice | undefined {
  // localOnly: the second try after a silent first one: an "online" voice that is slow to start is skipped for a voice installed on the computer
  const english = window.speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang) && (!localOnly || v.localService));
  if (localOnly && !english.length) return undefined;
  return (
    english.find((v) => /natural|neural|online/i.test(v.name) && /female|aria|jenny|neerja|sonia|libby|swara|zira/i.test(v.name)) ??
    english.find((v) => /natural|neural|online/i.test(v.name)) ??
    english.find((v) => /en[-_](IN|GB|US)/i.test(v.lang) && /female|zira|aria|heera|samantha|google/i.test(v.name)) ??
    english.find((v) => /en[-_](IN|GB|US)/i.test(v.lang)) ??
    english[0]
  );
}

/** Voices load late in Chrome; wait for them (at most ~1s) so the first sentence is not dropped or read in a robot default. */
function voicesReady(): Promise<void> {
  const synth = window.speechSynthesis;
  if (synth.getVoices().length) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener("voiceschanged", done);
      resolve();
    };
    synth.addEventListener("voiceschanged", done);
    window.setTimeout(done, 1000);
  });
}

/** Stops whatever the interviewer is saying (browser voice). */
export function stopSpeaking() {
  speakRun++;
  window.clearInterval(keepAlive);
  if (typeof window !== "undefined") window.speechSynthesis?.cancel();
}

/**
 * Speaks with the browser voice. onStart fires when sound really begins; if nothing starts within ~2.5s (no voice, muted engine)
 * the text is still shown and onEnd runs, so the interview never hangs.
 */
export function speak(text: string, onEnd?: () => void, opts: { volume?: number; onProgress?: (spoken: string) => void; onStart?: () => void } = {}) {
  if (!("speechSynthesis" in window)) {
    opts.onStart?.();
    opts.onProgress?.(text);
    return onEnd?.();
  }
  const mine = ++speakRun;
  window.clearInterval(keepAlive);
  window.speechSynthesis.cancel();
  void voicesReady().then(() => {
    // cancel() immediately followed by speak() is dropped by Chrome; give it a moment.
    window.setTimeout(() => {
      if (mine !== speakRun) return;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        window.clearInterval(keepAlive);
        opts.onProgress?.(text);
        if (mine === speakRun) onEnd?.();
      };
      // The first line (the welcome) is long and the browser voice can be slow to start. One silent try is not enough to give up:
      // try again with a voice installed on the computer, and only then show the text without sound.
      const attempt = (n: number) => {
        if (mine !== speakRun || finished) return;
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "en-IN";
        u.rate = 0.86;
        u.pitch = 1;
        u.volume = opts.volume ?? 1;
        const voice = pickVoice(n > 0);
        if (voice) {
          u.voice = voice;
          u.lang = voice.lang;
        }
        let started = false;
        const watchdog = window.setTimeout(() => {
          if (started || finished || mine !== speakRun) return;
          window.speechSynthesis.cancel();
          if (n < 1) return window.setTimeout(() => attempt(n + 1), 150);
          opts.onStart?.();
          finish();
        }, 3500);
        u.onstart = () => {
          started = true;
          window.clearTimeout(watchdog);
          opts.onStart?.();
          // Chrome stops speaking long text after ~15s unless it is nudged.
          keepAlive = window.setInterval(() => {
            if (!window.speechSynthesis.speaking) return;
            window.speechSynthesis.pause();
            window.speechSynthesis.resume();
          }, 10000);
        };
        // Live captions: reveal the text word by word as it is spoken.
        u.onboundary = (e) => {
          const end = text.indexOf(" ", e.charIndex + (e.charLength || 1));
          opts.onProgress?.(text.slice(0, end === -1 ? text.length : end));
        };
        u.onend = () => { window.clearTimeout(watchdog); finish(); };
        u.onerror = (ev) => {
          window.clearTimeout(watchdog);
          // "canceled"/"interrupted" come from our own retry or a newer line: not a failure to report
          if (n < 1 && !started && (ev as SpeechSynthesisErrorEvent).error !== "canceled" && (ev as SpeechSynthesisErrorEvent).error !== "interrupted") return attempt(n + 1);
          if (!/canceled|interrupted/.test((ev as SpeechSynthesisErrorEvent).error ?? "")) finish();
        };
        window.speechSynthesis.resume(); // a voice left "paused" by an earlier line stays silent
        window.speechSynthesis.speak(u);
      };
      attempt(0);
    }, 80);
  });
}
