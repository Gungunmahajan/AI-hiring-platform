"use client";
// The live video interviewer (Simli): a real-looking face whose lips follow her voice. The question text comes from the room
// (the HR's questions), her voice is made by our own voice service, and Simli turns that audio into the talking face.
// Same handle as the other interviewers, so the rest of the room does not change.
import { LogLevel, SimliClient } from "simli-client";
import { getSpeech, speeches } from "./headAvatar";
import { reportSoundBlocked } from "./interviewerVoice";
import type { AvatarHandle } from "./tavusClient";

type Say = { text: string; onEnd?: () => void; onStart?: () => void; onProgress?: (spoken: string) => void };
export type SimliAvatar = { stream: MediaStream; video: HTMLVideoElement; handle: AvatarHandle & { resume: () => void; prefetch: (text: string) => void; has: (text: string) => boolean } };

/** mp3 (base64) → PCM16, 16 kHz, mono: the only audio Simli takes. */
async function toPcm16(ctx: AudioContext, b64: string): Promise<{ pcm: Uint8Array; seconds: number }> {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const buf = await ctx.decodeAudioData(bin.buffer);
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * 16000)), 16000);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  const out = (await off.startRendering()).getChannelData(0);
  const pcm = new Int16Array(out.length);
  for (let i = 0; i < out.length; i++) pcm[i] = Math.max(-1, Math.min(1, out[i])) * 0x7fff;
  return { pcm: new Uint8Array(pcm.buffer), seconds: buf.duration };
}

export async function createSimli(interviewId: string, token: () => string | null): Promise<SimliAvatar> {
  const res = await fetch(`/api/interviews/${interviewId}/simli`, { method: "POST", headers: { "x-session-token": token() ?? "" } });
  if (!res.ok) throw new Error("simli token");
  const { session_token } = (await res.json()) as { session_token: string };

  const video = document.createElement("video");
  video.autoplay = true;
  video.playsInline = true;
  video.dataset.simli = "1";
  video.muted = true; // her voice comes from the audio element below
  const audio = document.createElement("audio");
  audio.autoplay = true;
  for (const el of [video, audio]) {
    el.style.cssText = "position:fixed;left:-10000px;top:0;width:2px;height:2px";
    document.body.appendChild(el);
  }
  const client = new SimliClient(session_token, video, audio, null, LogLevel.ERROR);
  let alive = true;
  let timers: number[] = [];
  let run = 0;
  client.on("stop", () => { alive = false; });
  client.on("error", () => { alive = false; });
  // the face must be live in 15 s, or the room keeps the 3D interviewer
  await Promise.race([client.start(), new Promise((_, rej) => window.setTimeout(() => rej(new Error("simli slow")), 9000))]).catch(async (e) => {
    await client.stop().catch(() => {});
    video.remove();
    audio.remove();
    throw e;
  });
  const stream = video.srcObject as MediaStream | null;
  if (!stream) {
    await client.stop().catch(() => {});
    video.remove();
    audio.remove();
    throw new Error("simli no stream");
  }
  const ctx = new AudioContext();
  const clear = () => {
    timers.forEach((t) => window.clearTimeout(t));
    timers = [];
  };

  const handle: SimliAvatar["handle"] = {
    ready: () => alive,
    prefetch: (text: string) => void getSpeech(interviewId, token, text).catch(() => {}),
    has: (text: string) => speeches.has(text),
    say: ({ text, onEnd, onStart, onProgress }: Say) => {
      const mine = ++run;
      clear();
      try { client.ClearBuffer(); } catch { /* nothing playing */ }
      void (async () => {
        try {
          if (!alive) throw new Error("simli gone");
          // her voice is made while the candidate reads / answers (prefetched), so the line starts at once; if not, wait for it
          const s = await getSpeech(interviewId, token, text, true).catch(() => getSpeech(interviewId, token, text, true));
          if (mine !== run) return;
          void ctx.resume().catch(() => {});
          void audio.play().catch(() => {});
          reportSoundBlocked(ctx.state !== "running" && audio.paused);
          const { pcm, seconds } = await toPcm16(ctx, s.audio);
          if (mine !== run) return;
          for (let i = 0; i < pcm.length; i += 6000) client.sendAudioData(pcm.slice(i, i + 6000));
          onStart?.();
          s.words.forEach((_, i) => timers.push(window.setTimeout(() => mine === run && onProgress?.(s.words.slice(0, i + 1).join(" ")), s.wtimes[i])));
          timers.push(window.setTimeout(() => {
            if (mine !== run) return;
            onProgress?.(text);
            onEnd?.();
          }, seconds * 1000 + 500));
        } catch (e) {
          console.warn("[Simli interviewer] could not say this line:", e);
          if (mine === run) { onProgress?.(text); window.setTimeout(() => mine === run && onEnd?.(), 1500); }
        }
      })();
    },
    stop: () => {
      run++;
      clear();
      try { client.ClearBuffer(); } catch { /* nothing playing */ }
    },
    resume: () => {
      void ctx.resume().catch(() => {});
      void audio.play().catch(() => {});
    },
    leave: async () => {
      alive = false;
      run++;
      clear();
      await client.stop().catch(() => {});
      void ctx.close().catch(() => {});
      video.remove();
      audio.remove();
    },
  };
  return { stream, video, handle };
}
