// Server-only. Makes the interviewer's voice (edge-tts or Piper, chosen with TTS_ENGINE) and remembers recent lines,
// so a line that was prepared in advance (the greeting) plays at once instead of waiting a few seconds for the engine.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
export type Speech = { data: Uint8Array; type: string };

const done = new Map<string, Speech>();
const pending = new Map<string, Promise<Speech | null>>();
const key = (text: string) => `${process.env.TTS_ENGINE}|${process.env.TTS_VOICE ?? ""}|${text}`;

export const ttsEnabled = () => process.env.TTS_ENGINE === "edge" || process.env.TTS_ENGINE === "piper";

async function make(text: string): Promise<Speech | null> {
  const engine = process.env.TTS_ENGINE;
  const dir = await mkdtemp(path.join(tmpdir(), "tts-"));
  try {
    if (engine === "edge") {
      const out = path.join(dir, "v.mp3");
      await run(process.env.TTS_PYTHON || "python", ["-m", "edge_tts", "--voice", process.env.TTS_VOICE || "en-IN-NeerjaNeural", "--rate=" + (process.env.TTS_RATE || "-12%"), "--text", text, "--write-media", out], { timeout: 20_000 });
      return { data: new Uint8Array(await readFile(out)), type: "audio/mpeg" };
    }
    const bin = process.env.TTS_PIPER_BIN;
    const model = process.env.TTS_PIPER_MODEL;
    if (engine !== "piper" || !bin || !model) return null;
    const out = path.join(dir, "v.wav");
    await new Promise<void>((resolve, reject) => {
      const p = execFile(bin, ["--model", model, "--output_file", out], { timeout: 20_000 }, (e) => (e ? reject(e) : resolve()));
      p.stdin?.end(text);
    });
    return { data: new Uint8Array(await readFile(out)), type: "audio/wav" };
  } catch {
    return null;
  } finally {
    void rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** The voice for `text`: from memory if it was made already, shared with a request already in progress, else made now. */
export function speech(text: string): Promise<Speech | null> {
  const k = key(text);
  const hit = done.get(k);
  if (hit) return Promise.resolve(hit);
  const going = pending.get(k);
  if (going) return going;
  const p = make(text).then((s) => {
    pending.delete(k);
    if (s) {
      if (done.size > 60) done.delete(done.keys().next().value as string);
      done.set(k, s);
    }
    return s;
  });
  pending.set(k, p);
  return p;
}

/** Starts making a line in the background (nobody waits for it). */
export function prepareSpeech(text: string) {
  if (ttsEnabled()) void speech(text);
}
