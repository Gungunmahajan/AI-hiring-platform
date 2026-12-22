import { getPosition } from "@/lib/positions";
import { updateInterview } from "@/lib/interviewStore";
import { authorise, finalize, json } from "@/lib/interviewServer";
import { DEFAULT_POLICY, EVENT_LABEL, EVENT_SEVERITY, type ProctorEventType, type ProctorPolicy } from "@/lib/interviewTypes";

const DEBOUNCE_MS = 4000; // the same violation within 4s counts once (blur + hidden fire together)
const AWAY: ProctorEventType[] = ["tab_hidden", "window_blur"];
const CAMERA: ProctorEventType[] = ["camera_off", "no_face", "virtual_camera", "looking_away"];

/** The text shown to the candidate: gentle first, firmer on repeats, a final notice last. */
function warningText(type: ProctorEventType, n: number, max: number) {
  const away = AWAY.includes(type) || type === "fullscreen_exit";
  if (n >= max) return "Your interview has been flagged for suspicious activity. Please continue following the interview guidelines.";
  if (n === 1) return away ? "Warning: We noticed that you switched away from the interview window. Please remain on the interview screen." : `Warning: ${EVENT_LABEL[type]}. Please follow the interview guidelines.`;
  return away ? "Second warning: Leaving the interview window repeatedly may affect your interview eligibility." : `Warning ${n} of ${max}: ${EVENT_LABEL[type]}. Repeated violations may affect your interview eligibility.`;
}

// POST /api/interviews/:id/events { type, detail, durationSec } → monitoring event reported by the room.
// Events are stored on the interview with the round, duration and running warning count. The role's proctoring policy
// (HR config, copied onto the interview when it starts) decides when the interview is flagged and when it ends.
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/events">) {
  const { id } = await ctx.params;
  const auth = await authorise(request, id);
  if (auth.error) return auth.error;

  const body = (await request.json().catch(() => ({}))) as { type?: string; detail?: string; durationSec?: number };
  const type = body.type as ProctorEventType;
  if (!(type in EVENT_SEVERITY)) return json({ error: "Unknown event." }, 400);
  const durationSec = Number.isFinite(body.durationSec) ? Math.max(0, Math.round(Number(body.durationSec))) : undefined;

  let policy: ProctorPolicy = auth.iv.proctorPolicy ?? DEFAULT_POLICY;
  if (!auth.iv.proctorPolicy) policy = (await getPosition(auth.iv.jobId))?.config.proctoring ?? DEFAULT_POLICY;

  // In an HR-approved voice-only interview camera events are informational.
  const severity = auth.iv.mode === "voice" && CAMERA.includes(type) ? "info" : EVENT_SEVERITY[type];

  const res = await updateInterview(id, (i) => {
    const now = Date.now();
    const at = new Date(now).toISOString();

    // The candidate is back: close the open "away" event with its duration, and flag one very long absence.
    if (type === "focus_returned") {
      const open = [...i.events].reverse().find((e) => AWAY.includes(e.type) && e.durationSec === undefined);
      if (open && durationSec !== undefined) open.durationSec = durationSec;
      let flag = false;
      if (durationSec !== undefined && durationSec > policy.maxInactiveSec && !i.flagged) {
        i.flagged = true;
        i.flagReason = `Away from the interview window for ${durationSec}s (limit ${policy.maxInactiveSec}s)`;
        i.warnings += 1;
        flag = true;
      }
      i.events.push({ type, severity: "info", detail: body.detail, at, durationSec, round: i.round });
      return { counted: flag, terminate: flag && i.warnings >= policy.maxWarnings, flagged: flag, away: true };
    }

    const recent = [...i.events].reverse().find((e) => now - new Date(e.at).getTime() < DEBOUNCE_MS && (e.type === type || (e.severity === "warning" && severity === "warning")));
    const counted = (severity === "warning" || severity === "critical") && !recent;
    if (counted) i.warnings += 1;
    i.events.push({ type, severity, detail: String(body.detail ?? "").slice(0, 300), at, durationSec, round: i.round, warningNo: i.warnings });

    // Policy checks. Each says why the interview is flagged; the interview ends only if the policy allows it.
    let reason = "";
    if (counted) {
      const tabs = i.events.filter((e) => AWAY.includes(e.type) && e.severity !== "info").length;
      const faces = i.events.filter((e) => e.type === "no_face" && /faces/.test(e.detail ?? "")).length;
      if (i.warnings >= policy.maxWarnings) reason = `${i.warnings} proctoring warnings (limit ${policy.maxWarnings}); last: ${EVENT_LABEL[type]}`;
      else if (AWAY.includes(type) && tabs > policy.maxTabSwitches) reason = `${tabs} tab / window switches (limit ${policy.maxTabSwitches})`;
      else if (type === "no_face" && /faces/.test(body.detail ?? "") && faces >= policy.multiFaceLimit) reason = `More than one person in view ${faces} times (limit ${policy.multiFaceLimit})`;
      else if (CAMERA.includes(type) && durationSec !== undefined && durationSec > policy.maxCameraInterruptionSec) reason = `Camera interrupted for ${durationSec}s (limit ${policy.maxCameraInterruptionSec}s)`;
    }
    if (reason) {
      i.flagged = true;
      i.flagReason = reason;
    }
    return { counted, terminate: Boolean(reason) && policy.autoTerminate, flagged: Boolean(reason), reason };
  });
  if (!res) return json({ error: "Interview not found." }, 404);

  const r = res.result as { counted: boolean; terminate: boolean; flagged: boolean; reason?: string };
  if (r.terminate) {
    const reason = `Flagged for review and ended: ${r.reason ?? res.interview.flagReason ?? "proctoring policy"}`;
    await finalize(id, "terminated", reason);
    return json({ terminated: true, reason, warnings: res.interview.warnings });
  }
  const n = res.interview.warnings;
  return json({
    terminated: false,
    counted: r.counted,
    flagged: r.flagged,
    severity,
    warnings: n,
    maxWarnings: policy.maxWarnings,
    label: EVENT_LABEL[type],
    message: r.counted ? warningText(type, r.flagged ? policy.maxWarnings : n, policy.maxWarnings) : undefined,
  });
}
