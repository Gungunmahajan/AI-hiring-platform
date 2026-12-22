// Shared types + rules for the AI interview room (safe to import on client and server).

/** Where a live interview is in its lifecycle (kept on the server; `status` stays the coarse state other screens use). */
export type InterviewStage = "waiting" | "ready_check" | "introduction" | "in_progress" | "follow_up" | "completing" | "evaluating" | "completed" | "failed";

export type InterviewStatus = "scheduled" | "in_progress" | "completed" | "terminated" | "expired";

// Sir's interview-flow categories. Round 1 (technical): skills / technical / role. Round 2 (HR): the rest.
/** "technical" = Round 1, "hr" = Round 2, "x1" = Round 3, "x2" = Round 4 ... */
export type InterviewRound = "technical" | "hr" | `x${number}`;

export type QCategory = "intro" | "skills" | "technical" | "role" | "background" | "location" | "cultural" | "behavioural" | "problem_solving";
export const CATEGORY_LABEL: Record<QCategory, string> = {
  intro: "Introduction",
  skills: "Skills match",
  technical: "Technical match",
  role: "Role & responsibility match",
  background: "Background",
  location: "Location & availability",
  cultural: "Cultural fit",
  behavioural: "Behavioural",
  problem_solving: "Problem solving",
};
export const ROUND_CATEGORIES: Record<"technical" | "hr", QCategory[]> = {
  technical: ["intro", "skills", "technical", "role"],
  hr: ["intro", "background", "location", "cultural", "behavioural", "problem_solving"],
};

export type Question = {
  id: string;
  text: string;
  skill: string;
  category?: QCategory;
  kind: "intro" | "technical" | "scenario" | "behavioral" | "follow_up";
  timeLimitSec: number;
  // set when the question comes from HR's blocks
  blockName?: string;
  expected?: string; // the possible answer the AI scores against
  weight?: number;
  minScore?: number; // answer must reach this (0–10)
  milestone?: boolean;
  onFail?: "reject" | "review";
  // survey form only
  qtype?: "mcq" | "text";
  options?: string[];
  correct?: number; // never sent to the candidate
};

export type AnswerEval = {
  score: number; // 0–10
  relevance: number; // 0–10
  depth: number; // 0–10
  communication: number; // 0–10
  feedback: string;
  summary?: string; // what the candidate actually said, in one line
  strengths?: string[]; // what was good in this answer
  gaps?: string[]; // what was missing, wrong or vague
  flags: string[]; // e.g. "possible AI-generated", "prompt injection attempt"
};

export type Answer = {
  questionId: string;
  text: string;
  startedAt: string;
  submittedAt: string;
  durationSec: number;
  typedChars: number;
  pastedChars: number;
  eval?: AnswerEval;
  partial?: boolean; // what the candidate had said / typed when the interview ended before they submitted it
};

export type Severity = "info" | "warning" | "critical";

export type ProctorEventType =
  | "tab_hidden"
  | "window_blur"
  | "fullscreen_exit"
  | "copy_attempt"
  | "paste_attempt"
  | "right_click"
  | "blocked_shortcut"
  | "devtools_open"
  | "extension_detected"
  | "multiple_screens"
  | "virtual_camera"
  | "camera_off"
  | "mic_off"
  | "no_face"
  | "looking_away"
  | "other_voice"
  | "screen_capture"
  | "resize"
  | "large_paste"
  | "network_lost"
  | "screen_share_stopped"
  | "focus_returned";

export type ProctorEvent = {
  type: ProctorEventType;
  severity: Severity;
  detail?: string;
  at: string;
  durationSec?: number; // how long the candidate was away / the camera was off / no face was seen
  round?: InterviewRound;
  warningNo?: number; // the warning count right after this event
};

/** Recruiter-configurable proctoring policy (HrConfig.proctoring); a copy is kept on each interview when it starts. */
export type ProctorPolicy = {
  maxWarnings: number; // warnings before the policy is applied
  maxTabSwitches: number; // tab switches / window changes allowed
  maxInactiveSec: number; // one absence from the interview window longer than this is serious
  maxCameraInterruptionSec: number; // camera off / no face for longer than this is serious
  multiFaceLimit: number; // "more than one person in view" events allowed
  autoTerminate: boolean; // end the interview when the policy is exceeded; otherwise only flag it for review
  requireScreenShare: boolean; // the candidate must share their entire screen in the device check (browser permission); HR can turn this off
};
export const DEFAULT_POLICY: ProctorPolicy = { maxWarnings: 3, maxTabSwitches: 3, maxInactiveSec: 60, maxCameraInterruptionSec: 60, multiFaceLimit: 3, autoTerminate: true, requireScreenShare: true };

export type Interview = {
  id: string;
  candidateFeedback?: { rating: number; comment: string; at: string }; // the candidate's review of the experience
  accessCode: string; // 6-digit code emailed to the candidate
  jobId: string;
  jobTitle: string;
  candidateName: string;
  candidateEmail: string;
  scheduledAt: string; // ISO
  durationMin: number;
  status: InterviewStatus;
  stage?: InterviewStage; // lifecycle stage; "completed" only after the closing message and the saved report
  createdAt: string;
  sessionToken?: string; // locks the room to one browser once started
  startedAt?: string;
  endedAt?: string;
  questions: Question[];
  currentIndex: number;
  questionIssuedAt?: string;
  answers: Answer[];
  draft?: { questionId: string; text: string; typedChars: number; pastedChars: number; at: string }; // the answer being given right now, saved as it is spoken so a half answer is not lost
  events: ProctorEvent[];
  warnings: number;
  systemCheck?: Record<string, { ok: boolean; detail?: string }>;
  report?: InterviewReport;
  endReason?: string;
  engine?: "claude" | "local";
  proctorPolicy?: ProctorPolicy; // policy in force for this interview (copied from the role's HR config at start)
  flagged?: boolean; // marked for recruiter review by the proctoring policy
  flagReason?: string;
  voiceOnlyApproved?: boolean; // HR may approve a camera-free interview (accessibility / no camera)
  mode?: "video" | "voice";
  reconnects?: number;
  rtc?: boolean; // candidate media was relayed through LiveKit
  survey?: boolean; // held as a written survey form (no camera, no mic) instead of the video room
  fromBooking?: boolean; // booked through the scheduling service: joining needs the emailed link token, not the access code
  round?: InterviewRound; // which AI interview round (from the booking)
  startedAtMs?: number;
  completion?: { companyName: string | null; resultWithin?: string; submittedAt: string; emailStatus: "pending" | "sent" | "failed" | "skipped" }; // the final submission and the candidate confirmation email
};

export type InterviewReport = {
  overall: number; // 0–100
  recommendation: "strong_yes" | "yes" | "maybe" | "no";
  integrity: number; // 0–100
  summary: string;
  strengths: string[];
  gaps: string[];
  skillScores: { skill: string; score: number }[];
  categoryScores?: { category: QCategory; label: string; score: number }[];
  /** Present when the questions have weights / minimum scores / milestones. */
  rules?: {
    weighted10: number;
    milestones: { id: string; text: string; score: number; min: number; passed: boolean; onFail: "reject" | "review" }[];
    belowMin: { id: string; text: string; score: number; min: number }[];
  };
};

/* ---------- Rules ---------- */

export const RULES = {
  joinEarlyMin: 10, // room opens 10 min before the slot
  joinLateMin: 30, // and closes 30 min after it
  maxWarnings: 3, // 3 warnings → interview auto-terminated
  questionCount: 6, // base questions (plus adaptive follow-ups)
  maxFollowUps: 2,
  minAnswerChars: 20,
  largePasteChars: 40,
};

/** What each proctoring event costs. "warning" adds a strike; "critical" ends the interview immediately. */
export const EVENT_SEVERITY: Record<ProctorEventType, Severity> = {
  tab_hidden: "warning",
  window_blur: "warning",
  fullscreen_exit: "warning",
  copy_attempt: "info",
  paste_attempt: "warning",
  right_click: "info",
  blocked_shortcut: "info",
  devtools_open: "critical",
  extension_detected: "warning",
  multiple_screens: "warning",
  virtual_camera: "critical",
  camera_off: "warning",
  mic_off: "info",
  no_face: "warning",
  looking_away: "warning",
  other_voice: "warning",
  screen_capture: "warning",
  resize: "info",
  large_paste: "warning",
  network_lost: "info",
  screen_share_stopped: "warning",
  focus_returned: "info",
};

export const EVENT_LABEL: Record<ProctorEventType, string> = {
  tab_hidden: "Switched tab / minimised window",
  window_blur: "Left the interview window",
  fullscreen_exit: "Exited full screen",
  copy_attempt: "Tried to copy text",
  paste_attempt: "Tried to paste text",
  right_click: "Right-click blocked",
  blocked_shortcut: "Blocked keyboard shortcut",
  devtools_open: "Developer tools opened",
  extension_detected: "Browser extension interfering with the page",
  multiple_screens: "Multiple monitors detected",
  virtual_camera: "Virtual camera / screen feed detected",
  camera_off: "Camera turned off or covered",
  mic_off: "Microphone muted",
  no_face: "No face visible in camera",
  looking_away: "Looking away from the screen",
  other_voice: "Another voice heard in the background",
  screen_capture: "Screenshot / screen capture key pressed",
  resize: "Window resized",
  large_paste: "Large block of text inserted at once",
  network_lost: "Network connection lost",
  screen_share_stopped: "Screen sharing stopped",
  focus_returned: "Returned to the interview window",
};

/** Who the candidate talks to. Her photo is /public/hr-interviewer.webp. */
export const INTERVIEWER = { name: "Anna", title: "Hiring Manager" };

/** The first thing the interviewer says. The server prepares its voice while the questions are being written. */
export const greeting = (firstName: string) => `Hello ${firstName}! I'm ${INTERVIEWER.name}, the ${INTERVIEWER.title}, and I'll be conducting your interview today. How are you doing today?`;

export const CANDIDATE_RULES = [
  "This interview is recorded (your camera and voice) and shared only with the hiring team.",
  "Do not switch tabs, open other apps or minimise the window.",
  "Keep your camera on and your face clearly visible. Only you may be in the room.",
  "Copy, paste, right-click and shortcut keys are disabled.",
  "Use one monitor only. Disconnect extra displays and virtual cameras.",
  "Answer in your own words. Answers are checked for AI-generated or copied text.",
  "Any rule violation is recorded. Three warnings disqualify the candidate.",
];
