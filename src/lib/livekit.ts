// LiveKit access goes through the Python interview service (interview-service/), which holds the
// LiveKit API key/secret. This Next.js server only holds a shared internal key; browsers get nothing
// but a short-lived, single-room token. See src/lib/interviewService.ts for configuration.
// Without the service the interview still works; real-time media is simply not relayed.
import { InterviewServiceError, interviewServiceEnabled, serviceFetch } from "./interviewService";

export { InterviewServiceError };

export type LiveKitRole = "candidate" | "observer";
export type LiveKitAccess = { url: string; token: string; room: string; identity: string; expiresAt: string };

export const liveKitEnabled = interviewServiceEnabled;

async function call<T>(path: string, body: unknown): Promise<T> {
  const r = await serviceFetch<T>("POST", path, body, 10_000);
  if (!r.ok) throw new InterviewServiceError(r.status >= 500 ? "Video service error." : "Video service rejected the request.");
  return r.data;
}

/** Ensures the interview's room exists and returns a token for it. Null when LiveKit isn't configured. */
export async function livekitAccess(interviewId: string, role: LiveKitRole, name: string): Promise<LiveKitAccess | null> {
  if (!liveKitEnabled()) return null;
  const d = await call<{ url: string; token: string; room: string; identity: string; expires_at: string }>("/api/interview/generate-token", {
    interview_id: interviewId,
    role,
    name: name.slice(0, 80) || role,
  });
  return { url: d.url, token: d.token, room: d.room, identity: d.identity, expiresAt: d.expires_at };
}

/** Disconnects everyone and deletes the room. Never throws: the interview has already ended. */
export async function closeLiveKitRoom(interviewId: string): Promise<void> {
  if (!liveKitEnabled()) return;
  try {
    await call("/api/interview/close-room", { interview_id: interviewId });
  } catch (e) {
    console.error(`[livekit] could not close room for ${interviewId}; LiveKit will close it after its empty timeout`, e);
  }
}
