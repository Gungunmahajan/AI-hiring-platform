// Tavus Conversational Video Interface: the interviewer's face and voice (lip-synced video).
// The interview itself (questions, follow-ups, scoring) stays on our side with Claude; Tavus runs in "echo" mode,
// so it only speaks the text we send it. The API key never leaves the server.
const API = "https://tavusapi.com/v2";

type Live = Map<string, string>; // interview id → Tavus conversation id
const g = globalThis as unknown as { __tavusLive?: Live };
const live: Live = (g.__tavusLive ??= new Map());

export function tavusEnabled() {
  return Boolean(process.env.TAVUS_API_KEY && process.env.TAVUS_PAL_ID && process.env.TAVUS_REPLICA_ID);
}

async function call(path: string, init?: RequestInit) {
  return fetch(`${API}${path}`, {
    ...init,
    headers: { "x-api-key": process.env.TAVUS_API_KEY ?? "", "Content-Type": "application/json", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
}

/** Starts (or re-joins) the avatar for an interview. Returns the room URL the browser joins, or null if Tavus is unavailable. */
export async function startAvatar(interviewId: string, durationMin: number): Promise<{ url: string; conversationId: string } | null> {
  if (!tavusEnabled()) return null;
  // Only one live avatar per interview: end the old one before opening a new one (reconnect).
  const old = live.get(interviewId);
  if (old) await endConversation(old);
  try {
    const r = await call("/conversations", {
      method: "POST",
      body: JSON.stringify({
        pal_id: process.env.TAVUS_PAL_ID,
        face_id: process.env.TAVUS_REPLICA_ID,
        conversation_name: `interview-${interviewId}`,
        properties: {
          max_call_duration: Math.round((durationMin + 10) * 60),
          participant_left_timeout: 45,
          participant_absent_timeout: 180,
        },
      }),
    });
    if (!r.ok) {
      console.error("[tavus] create conversation failed", r.status, (await r.text()).slice(0, 300));
      return null;
    }
    const d = (await r.json()) as { conversation_id?: string; conversation_url?: string };
    if (!d.conversation_id || !d.conversation_url) return null;
    live.set(interviewId, d.conversation_id);
    return { url: d.conversation_url, conversationId: d.conversation_id };
  } catch (e) {
    console.error("[tavus] create conversation error", e instanceof Error ? e.message : e);
    return null;
  }
}

async function endConversation(conversationId: string) {
  try {
    await call(`/conversations/${encodeURIComponent(conversationId)}/end`, { method: "POST" });
  } catch {
    /* already over, or Tavus unreachable: it also ends itself when the candidate leaves */
  }
}

/** Ends the avatar for an interview (called when the interview finishes). Safe to call twice. */
export async function stopAvatar(interviewId: string) {
  const id = live.get(interviewId);
  if (!id) return;
  live.delete(interviewId);
  await endConversation(id);
}

let preview: { url: string | null; at: number } | null = null;

/** Still picture of the interviewer's face (hosted by Tavus), shown while her video connects. Cached for an hour. */
export async function previewImage(): Promise<string | null> {
  if (!tavusEnabled()) return null;
  if (preview && Date.now() - preview.at < 3_600_000) return preview.url;
  let url: string | null = null;
  try {
    const r = await call(`/replicas/${encodeURIComponent(process.env.TAVUS_REPLICA_ID ?? "")}`);
    if (r.ok) url = ((await r.json()) as { thumbnail_image_url?: string }).thumbnail_image_url ?? null;
  } catch {
    /* no picture: the card shows a plain placeholder */
  }
  preview = { url, at: Date.now() };
  return url;
}
