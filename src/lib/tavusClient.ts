"use client";
// Browser side of the Tavus video interviewer. We join the Tavus room only to watch and hear the interviewer
// (camera and mic stay off here: the candidate's voice is handled by our own speech-to-text), and we send it
// the text to say. It speaks with lip-sync; "stopped speaking" tells the room when to listen again.
import Daily, { type DailyCall } from "@daily-co/daily-js";

type Say = { text: string; onEnd?: () => void; onStart?: () => void; onProgress?: (spoken: string) => void };
export type AvatarHandle = {
  say: (s: Say) => void;
  stop: () => void;
  ready: () => boolean;
  leave: () => Promise<void>;
};

// Caption pacing: time to speak a word grows with its length, and she pauses at punctuation. The speed (ms per letter) is
// learned from how long she really took on earlier lines, so the words stay in step with her voice.
let msPerChar = 62;
const PAUSE = { sentence: 380, comma: 160 };
function wordTimes(words: string[]) {
  let t = 0;
  return words.map((w) => {
    t += (w.replace(/[^\p{L}\p{N}]/gu, "").length + 1.5) * msPerChar;
    const at = t;
    if (/[.!?]["')]?$/.test(w)) t += PAUSE.sentence;
    else if (/[,;:]$/.test(w)) t += PAUSE.comma;
    return at; // when this word has been spoken
  });
}
const MS_PER_WORD = 420; // only used for the safety timeout below

export async function connectAvatar(
  url: string,
  conversationId: string,
  cb: { onStream: (s: MediaStream | null) => void; onState: (s: "live" | "lost") => void },
): Promise<AvatarHandle> {
  const call: DailyCall = Daily.createCallObject({ audioSource: false, videoSource: false, subscribeToTracksAutomatically: true });
  let stream: MediaStream | null = null;
  let live = false;
  let pending: Say | null = null;
  let timers: number[] = [];
  let gen = 0;
  let t0 = 0; // when she actually began speaking the current line (captions follow this)
  let started = false; // the interviewer has begun speaking the current line
  let markReady: () => void = () => {};
  const readyP = new Promise<void>((res) => (markReady = res));

  const clear = () => {
    timers.forEach((t) => window.clearTimeout(t));
    timers = [];
  };

  const addTrack = (t: MediaStreamTrack) => {
    if (!stream) stream = new MediaStream();
    stream.getTracks().filter((x) => x.kind === t.kind).forEach((x) => stream!.removeTrack(x));
    stream.addTrack(t);
    cb.onStream(new MediaStream(stream.getTracks())); // new object so React re-attaches it
  };

  const finish = (mine: number) => {
    if (mine !== gen || !pending) return;
    const p = pending;
    pending = null;
    clear();
    p.onProgress?.(p.text);
    p.onEnd?.();
  };

  call.on("track-started", (e) => {
    if (!e?.participant || e.participant.local || !e.track) return;
    if (e.track.kind === "video" || e.track.kind === "audio") addTrack(e.track);
    if (e.track.kind === "video") window.setTimeout(markReady, 1500); // the face is up; give the interviewer a moment to be ready to talk
  });
  call.on("app-message", (e) => {
    const m = (e as { data?: { message_type?: string; event_type?: string; properties?: { role?: string } } }).data;
    if (m?.event_type === "system.replica_joined" || m?.event_type === "system.pal_joined") markReady();
    if (!m || m.message_type !== "conversation") return;
    const role = m.properties?.role;
    if (role && role !== "pal" && role !== "replica") return;
    if (m.event_type === "conversation.started_speaking") {
      started = true;
      t0 = Date.now();
      pending?.onStart?.();
    } else if (m.event_type === "conversation.stopped_speaking") {
      // learn her real speed from this line (only a whole, uninterrupted line)
      const dur = (m.properties as { duration?: number; interrupted?: boolean } | undefined)?.duration;
      const intr = (m.properties as { interrupted?: boolean } | undefined)?.interrupted;
      if (pending && dur && !intr && dur > 1) {
        const ws = pending.text.split(/\s+/).filter(Boolean);
        const was = msPerChar;
        msPerChar = 62;
        const modelled = wordTimes(ws)[ws.length - 1] ?? 0;
        msPerChar = Math.min(110, Math.max(40, was * ((dur * 1000) / Math.max(1, modelled * (was / 62)))));
      }
      finish(gen);
    }
  });
  call.on("left-meeting", () => {
    live = false;
    cb.onState("lost");
  });
  call.on("error", () => {
    live = false;
    cb.onState("lost");
  });

  await call.join({ url, startVideoOff: true, startAudioOff: true });
  live = true;
  cb.onState("live");
  await Promise.race([readyP, new Promise((res) => window.setTimeout(res, 10000))]); // do not talk to a face that is not ready yet

  const send = (event_type: string, properties: Record<string, unknown>) =>
    call.sendAppMessage({ message_type: "conversation", event_type, conversation_id: conversationId, properties }, "*");

  return {
    ready: () => live,
    say(s) {
      clear();
      const mine = ++gen;
      pending = s;
      started = false;
      const words = s.text.split(/\s+/).filter(Boolean);
      send("conversation.echo", { modality: "text", text: s.text, done: true });
      // If she has not started speaking shortly after, the first message was lost: send it again (twice at most).
      [3500, 7000].forEach((ms) =>
        timers.push(
          window.setTimeout(() => {
            if (mine === gen && !started && live) send("conversation.echo", { modality: "text", text: s.text, done: true });
          }, ms),
        ),
      );
      // Captions + a safety net: if no "stopped speaking" arrives, end after the expected speaking time.
      t0 = Date.now() + 4000; // if no "started speaking" arrives, captions begin after 4 s anyway
      const times = wordTimes(words);
      const total = Math.max(words.length * 250, times[times.length - 1] ?? 0) + 2000;
      timers.push(
        window.setInterval(() => {
          if (Date.now() < t0) return; // captions start with her voice, not before
          const el = Date.now() - t0;
          const n = Math.min(words.length, Math.max(1, times.filter((x) => x <= el + 200).length)); // a word shows just as it is spoken
          if (mine === gen) s.onProgress?.(words.slice(0, n).join(" "));
        }, 250),
      );
      timers.push(window.setTimeout(() => finish(mine), total + 9000 + words.length * (MS_PER_WORD - 250)));
    },
    stop() {
      gen++;
      pending = null;
      clear();
      if (live) send("conversation.interrupt", {});
    },
    async leave() {
      live = false;
      clear();
      try {
        await call.leave();
      } catch {
        /* already left */
      }
      call.destroy();
      cb.onStream(null);
    },
  };
}
