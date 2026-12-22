// Camera / microphone / speaker / connection helpers for the pre-interview setup and the AI room.
// Browser-only. No API keys live here — all AI calls go through our own /api routes.

export type DeviceLists = { cameras: MediaDeviceInfo[]; mics: MediaDeviceInfo[]; speakers: MediaDeviceInfo[] };
export type PermState = "granted" | "denied" | "prompt" | "unknown";
export type Quality = "excellent" | "good" | "fair" | "poor" | "offline";

export function mediaSupported() {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && !!navigator.mediaDevices?.enumerateDevices;
}

export async function listDevices(): Promise<DeviceLists> {
  const all = await navigator.mediaDevices.enumerateDevices();
  // Before permission is granted, browsers return devices with empty ids/labels — drop those duplicates.
  const named = (kind: MediaDeviceKind) => all.filter((d) => d.kind === kind && d.deviceId);
  return { cameras: named("videoinput"), mics: named("audioinput"), speakers: named("audiooutput") };
}

/** Permission state via the Permissions API (Chrome/Edge; Firefox/Safari may return "unknown"). */
export async function queryPermission(name: "camera" | "microphone"): Promise<PermState> {
  try {
    const s = await navigator.permissions.query({ name: name as PermissionName });
    return s.state as PermState;
  } catch {
    return "unknown";
  }
}

/** Subscribe to permission changes (user flips it in the address bar). Returns an unsubscribe fn. */
export function watchPermission(name: "camera" | "microphone", cb: (s: PermState) => void): () => void {
  let status: PermissionStatus | null = null;
  const on = () => status && cb(status.state as PermState);
  navigator.permissions
    ?.query({ name: name as PermissionName })
    .then((s) => {
      status = s;
      s.addEventListener("change", on);
    })
    .catch(() => {});
  return () => status?.removeEventListener("change", on);
}

/** Human-readable message for getUserMedia errors. */
export function mediaErrorMessage(err: unknown, what = "camera or microphone"): { code: string; message: string } {
  const name = err instanceof DOMException || err instanceof Error ? err.name : "Error";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return { code: "denied", message: `Permission to use your ${what} was blocked. Allow it in the browser (see instructions) and try again.` };
    case "NotFoundError":
    case "DevicesNotFoundError":
      return { code: "notfound", message: `No ${what} was found. Connect one and click Retry.` };
    case "NotReadableError":
    case "TrackStartError":
      return { code: "busy", message: `Your ${what} is being used by another app (Zoom, Teams, Meet…). Close it and click Retry.` };
    case "OverconstrainedError":
      return { code: "notfound", message: `The selected ${what} is no longer available. Pick another device.` };
    case "SecurityError":
      return { code: "insecure", message: "Camera and microphone need a secure (https) connection." };
    case "AbortError":
      return { code: "abort", message: `The ${what} could not start. Unplug and reconnect it, then Retry.` };
    default:
      return { code: "error", message: `Could not start your ${what}.` };
  }
}

export async function getCamera(deviceId?: string): Promise<MediaStreamTrack> {
  const s = await navigator.mediaDevices.getUserMedia({
    video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } : { width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  return s.getVideoTracks()[0];
}

export async function getMic(deviceId?: string): Promise<MediaStreamTrack> {
  const s = await navigator.mediaDevices.getUserMedia({
    audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  return s.getAudioTracks()[0];
}

/** Replace the track of one kind in a stream, stopping the old one. */
export function swapTrack(stream: MediaStream, track: MediaStreamTrack) {
  stream.getTracks().filter((t) => t.kind === track.kind).forEach((t) => {
    t.stop();
    stream.removeTrack(t);
  });
  stream.addTrack(track);
}

export function stopStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((t) => t.stop());
}

/* ---------------- audio level ---------------- */

export class AudioMeter {
  private ctx: AudioContext;
  private analyser: AnalyserNode;
  private src: MediaStreamAudioSourceNode;
  private buf: Uint8Array<ArrayBuffer>;
  constructor(track: MediaStreamTrack) {
    this.ctx = new AudioContext();
    this.src = this.ctx.createMediaStreamSource(new MediaStream([track]));
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.src.connect(this.analyser);
    this.buf = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
  }
  /** 0–1 RMS level, scaled for display. */
  level() {
    this.analyser.getByteTimeDomainData(this.buf);
    let s = 0;
    for (const v of this.buf) s += ((v - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(s / this.buf.length) * 5);
  }
  close() {
    this.src.disconnect();
    this.ctx.close().catch(() => {});
  }
}

/** Record `ms` of microphone audio and return a playable blob URL. */
export async function recordSample(track: MediaStreamTrack, ms = 3000): Promise<string> {
  const rec = new MediaRecorder(new MediaStream([track]));
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start();
  await new Promise((r) => setTimeout(r, ms));
  rec.stop();
  await done;
  return URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || "audio/webm" }));
}

/* ---------------- speakers ---------------- */

type SinkAudio = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };

export function speakerSelectionSupported() {
  return typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
}

/** Route an <audio>/<video> element to a speaker (Chrome/Edge). */
export async function setSink(el: HTMLMediaElement, sinkId: string) {
  const a = el as SinkAudio;
  if (a.setSinkId && sinkId) await a.setSinkId(sinkId);
}

/** Plays a short two-note chime on the chosen output device. */
export async function playTestSound(sinkId?: string, volume = 0.8): Promise<void> {
  const ctx = new AudioContext();
  const dest = ctx.createMediaStreamDestination();
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(dest);
  const t = ctx.currentTime;
  [
    [660, 0],
    [880, 0.35],
  ].forEach(([f, at]) => {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = f;
    o.connect(gain);
    o.start(t + at);
    o.stop(t + at + 0.32);
  });
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(0.35 * volume, t + 0.03);
  gain.gain.setValueAtTime(0.35 * volume, t + 0.6);
  gain.gain.linearRampToValueAtTime(0, t + 0.68);

  const audio = new Audio() as SinkAudio;
  audio.srcObject = dest.stream;
  if (sinkId) await setSink(audio, sinkId).catch(() => {});
  await audio.play();
  await new Promise((r) => setTimeout(r, 800));
  audio.pause();
  audio.srcObject = null;
  await ctx.close();
}

/* ---------------- connection ---------------- */

/** Round-trip time to our own server (median of n pings). Returns null if unreachable. */
export async function measureRtt(n = 3, timeoutMs = 4000): Promise<number | null> {
  const times: number[] = [];
  for (let i = 0; i < n; i++) {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), timeoutMs);
    const t0 = performance.now();
    try {
      const r = await fetch(`/api/ping?_=${Math.random()}`, { cache: "no-store", signal: ctrl.signal });
      if (r.ok) times.push(performance.now() - t0);
    } catch {
      /* lost */
    } finally {
      clearTimeout(to);
    }
  }
  if (!times.length) return null;
  times.sort((a, b) => a - b);
  return Math.round(times[Math.floor(times.length / 2)]);
}

export function qualityFrom(rtt: number | null, online = true): Quality {
  if (!online || rtt === null) return "offline";
  if (rtt < 150) return "excellent";
  if (rtt < 300) return "good";
  if (rtt < 600) return "fair";
  return "poor";
}

/** Downlink estimate from the Network Information API (Chrome/Edge only). */
export function downlinkMbps(): number | null {
  const c = (navigator as Navigator & { connection?: { downlink?: number } }).connection;
  return typeof c?.downlink === "number" ? c.downlink : null;
}

/**
 * WebRTC connectivity: gather ICE candidates against a public STUN server.
 * "srflx" means UDP reaches the internet (real-time media will work); "host" only means a firewall/VPN blocks UDP.
 */
export async function checkWebRTC(timeoutMs = 5000): Promise<{ ok: boolean; detail: string }> {
  if (typeof RTCPeerConnection === "undefined") return { ok: false, detail: "WebRTC is not supported in this browser." };
  const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
  pc.createDataChannel("probe");
  const types = new Set<string>();
  const done = new Promise<void>((resolve) => {
    const to = setTimeout(resolve, timeoutMs);
    pc.onicecandidate = (e) => {
      if (!e.candidate) {
        clearTimeout(to);
        resolve();
        return;
      }
      const m = / typ (\w+)/.exec(e.candidate.candidate);
      if (m) types.add(m[1]);
      if (types.has("srflx")) {
        clearTimeout(to);
        resolve();
      }
    };
  });
  try {
    await pc.setLocalDescription(await pc.createOffer());
    await done;
  } finally {
    pc.close();
  }
  if (types.has("srflx") || types.has("relay")) return { ok: true, detail: "Real-time media can connect" };
  if (types.size) return { ok: true, detail: "UDP looks blocked (VPN/firewall) — media may be slower" };
  return { ok: false, detail: "WebRTC could not gather any network route" };
}

/** Browser permission instructions shown when access is blocked. */
export function permissionHelp(): { browser: string; steps: string[] } {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/Edg\//.test(ua))
    return { browser: "Microsoft Edge", steps: ["Click the lock icon left of the address bar.", "Set Camera and Microphone to “Allow”.", "Reload this page."] };
  if (/Firefox\//.test(ua))
    return { browser: "Firefox", steps: ["Click the camera/microphone icon in the address bar.", "Remove the “Blocked” permissions.", "Reload and choose “Allow” when asked."] };
  if (/Safari\//.test(ua) && !/Chrome\//.test(ua))
    return { browser: "Safari", steps: ["Open Safari → Settings for This Website.", "Set Camera and Microphone to “Allow”.", "Reload this page."] };
  return {
    browser: "Google Chrome",
    steps: ["Click the tune/lock icon left of the address bar.", "Turn on Camera and Microphone (or “Reset permission”).", "Reload this page.", "Windows: Settings → Privacy & security → Camera / Microphone → allow desktop apps & browsers."],
  };
}
