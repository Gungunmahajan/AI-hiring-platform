// Browser side of Speechmatics real-time speech-to-text. It looks like the browser's SpeechRecognition (start / stop /
// onresult / onend / onerror) so the interview room can use either one. The room's microphone audio is sent over a
// WebSocket as 16 kHz PCM; partial and final transcripts come back. The page never sees the API key: it gets a short-lived
// token from /api/interviews/:id/stt-token.

import type { SpeechRecognitionLike } from "./proctor";

export type SttToken = { jwt: string; url: string; language: string };

/** onOtherVoice fires when a second speaker is clearly heard (someone talking near the candidate, or a prompter). */
export function makeSpeechmaticsRecognizer(stream: MediaStream, t: SttToken, onOtherVoice?: (words: number) => void): SpeechRecognitionLike | null {
  const track = stream.getAudioTracks()[0];
  if (!track || typeof AudioContext === "undefined" || typeof WebSocket === "undefined") return null;

  let ws: WebSocket | null = null;
  let ctx: AudioContext | null = null;
  let node: ScriptProcessorNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let seq = 0;
  let started = false;
  let stopped = false;
  const spoken = new Map<string, number>(); // words heard per speaker label
  let flaggedAt = 0;

  const rec: SpeechRecognitionLike = {
    continuous: true,
    interimResults: true,
    lang: t.language,
    onresult: null,
    onend: null,
    onerror: null,
    start() {
      stopped = false;
      seq = 0;
      started = false;
      ws = new WebSocket(`${t.url}?jwt=${encodeURIComponent(t.jwt)}`);
      ws.binaryType = "arraybuffer";
      ws.onopen = () => {
        ws?.send(
          JSON.stringify({
            message: "StartRecognition",
            audio_format: { type: "raw", encoding: "pcm_s16le", sample_rate: 16000 },
            transcription_config: { language: t.language, enable_partials: true, operating_point: "enhanced", max_delay: 2, diarization: "speaker" },
          }),
        );
      };
      ws.onmessage = (ev) => {
        if (typeof ev.data !== "string") return;
        const m = JSON.parse(ev.data) as { message?: string; metadata?: { transcript?: string }; reason?: string; results?: { alternatives?: { speaker?: string }[]; type?: string }[] };
        if (m.message === "RecognitionStarted") {
          started = true;
          beginAudio();
        } else if (m.message === "AddPartialTranscript" || m.message === "AddTranscript") {
          const text = (m.metadata?.transcript ?? "").trim();
          if (!text) return;
          if (m.message === "AddTranscript" && onOtherVoice) {
            for (const r of m.results ?? []) {
              const sp = r.alternatives?.[0]?.speaker;
              if (r.type === "word" && sp && sp !== "UU") spoken.set(sp, (spoken.get(sp) ?? 0) + 1);
            }
            const sorted = [...spoken.values()].sort((a, b) => b - a);
            const other = sorted.slice(1).reduce((x, y) => x + y, 0);
            if (other >= 8 && Date.now() - flaggedAt > 60_000) {
              flaggedAt = Date.now();
              spoken.clear();
              onOtherVoice(other);
            }
          }
          rec.onresult?.({ resultIndex: 0, results: [{ isFinal: m.message === "AddTranscript", 0: { transcript: text } }] });
        } else if (m.message === "Error") {
          rec.onerror?.({ error: m.reason ?? "speechmatics" });
        }
      };
      ws.onerror = () => rec.onerror?.({ error: "network" });
      ws.onclose = () => {
        teardownAudio();
        if (!stopped) rec.onend?.();
      };
    },
    stop() {
      stopped = true;
      teardownAudio();
      try {
        if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ message: "EndOfStream", last_seq_no: seq }));
        ws?.close();
      } catch {
        /* already closed */
      }
      ws = null;
    },
  };

  function beginAudio() {
    try {
      ctx = new AudioContext({ sampleRate: 16000 });
      source = ctx.createMediaStreamSource(new MediaStream([track]));
      node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (e) => {
        if (!started || !ws || ws.readyState !== WebSocket.OPEN) return;
        const f = e.inputBuffer.getChannelData(0);
        const pcm = new Int16Array(f.length);
        for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-1, Math.min(1, f[i])) * 0x7fff;
        ws.send(pcm.buffer);
        seq += 1;
      };
      source.connect(node);
      node.connect(ctx.destination); // required for the processor to run; it outputs silence
    } catch {
      rec.onerror?.({ error: "audio" });
    }
  }

  function teardownAudio() {
    try {
      node?.disconnect();
      source?.disconnect();
      void ctx?.close();
    } catch {
      /* already closed */
    }
    node = source = ctx = null;
  }

  return rec;
}
