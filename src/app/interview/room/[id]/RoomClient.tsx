"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CANDIDATE_RULES, EVENT_LABEL, INTERVIEWER, RULES, type InterviewRound, type ProctorEventType } from "@/lib/interviewTypes";
import { loadFaceDetector, readFaces } from "@/lib/faceCheck";
import { makeSpeechmaticsRecognizer, type SttToken } from "@/lib/speechmatics";
import { devtoolsLikelyOpen, frameBrightness, isVirtualCamera, makeRecognizer, scanForExtensions } from "@/lib/proctor";
import { onSoundBlocked, resumeSound, setAvatarVoice, setVoiceSession, speakNatural as speak, stopVoice } from "@/lib/interviewerVoice";
import { connectAvatar, type AvatarHandle } from "@/lib/tavusClient";
import { getCamera, getMic, listDevices, mediaErrorMessage, measureRtt, qualityFrom, stopStream, swapTrack, type DeviceLists, type Quality } from "@/lib/media";
import { joinRtc, type RtcHandle } from "@/lib/rtc";
import { DeviceSetup, type SetupResult } from "./DeviceSetup";
import { Guidelines } from "./Guidelines";
import { Feedback } from "./Feedback";
import { ReadyScreen } from "./ReadyScreen";
import { PhoneOffIcon, MicIcon, MicOffIcon, SpeakerIcon, CaptionsIcon, CamIcon, CamOffIcon } from "./ui";
import { InterviewerTile } from "./InterviewerTile";
import { InterviewerScene } from "./AiAvatar";

// After the candidate stops talking the answer is submitted automatically. A short answer gets a longer pause (people think
// mid-sentence), so the interviewer does not cut in while they are still gathering their thoughts.
// How long to wait after the candidate stops talking before moving to the next question. A finished sentence (the transcript
// ends with . ? or !) moves on quickly; a trailing, unfinished sentence waits a little longer so nobody is cut off mid-thought.
const silenceFor = (words: number, text = "") => (/[.?!]["')]?\s*$/.test(text.trim()) && words >= 4 ? 900 : words < 10 ? 1800 : 1300); // pause after the last word before the answer is sent (short, so the next question comes quickly)

type Info = {
  id: string;
  jobTitle: string;
  candidateName: string;
  scheduledAt: string;
  durationMin: number;
  status: string;
  opensAt: string;
  closesAt: string;
  warnings: number;
  maxWarnings: number;
  endReason?: string;
  voiceOnlyApproved: boolean;
  mode?: "video" | "voice";
  round?: InterviewRound;
  requireScreenShare?: boolean;
  startedAt?: string | null;
  questionCount?: number;
  companyName?: string | null;
  resultWithin?: string | null;
  submittedAt?: string | null;
};
type Q = { id: string; text: string; kind: string; skill: string; timeLimitSec: number; number: number; total: number; upcoming?: string; more?: string[] };
/** Events the candidate is warned about the moment they happen. */
const INSTANT_WARN = new Set<ProctorEventType>(["tab_hidden", "window_blur", "copy_attempt", "paste_attempt", "right_click", "blocked_shortcut", "screen_capture", "multiple_screens", "devtools_open", "fullscreen_exit"]);
type Prefetcher = { prefetch?: (t: string) => void; has?: (t: string) => boolean };
type Phase = "loading" | "lobby" | "setup" | "ready" | "interview" | "ended" | "error";

/** Opening welcome: personal, for this role; ends by asking if the candidate is ready. The first question waits for a spoken "yes". */
function welcomeText(name: string, jobTitle: string, round: InterviewRound) {
  void round;
  return `Hello ${name}! Welcome to your interview for the ${jobTitle} position. I hope you're doing well today. Before we begin, I just want to confirm: are you ready to start your interview?`;
}

/** Said after the candidate confirms they are ready, just before the first question. */
function readyText(name: string) {
  return `Great, ${name}! Thank you. Let's get started. I'll be asking you a series of questions related to your role, skills and experience. Please take your time and answer comfortably.`;
}

/** Final goodbye. The interview is only marked completed after she has finished saying it. */
function closingText(name: string) {
  return `Excellent, ${name}! That brings us to the end of our interview. Thank you for taking the time to answer all the questions. It was a pleasure speaking with you today. Your responses have been successfully recorded for evaluation. Our team will review your interview results and update you about the next steps. Have a wonderful day. Goodbye!`;
}

const tokenKey = (id: string) => `interview-token:${id}`;
// the session token is also kept in localStorage: a power cut or a closed browser must not lock the candidate out of their own interview
const saveToken = (id: string, t: string) => { try { sessionStorage.setItem(tokenKey(id), t); localStorage.setItem(tokenKey(id), JSON.stringify({ t, at: Date.now() })); } catch { /* no storage */ } };
const loadToken = (id: string): string | null => {
  try {
    const s = sessionStorage.getItem(tokenKey(id));
    if (s) return s;
    const raw = localStorage.getItem(tokenKey(id));
    const o = raw ? (JSON.parse(raw) as { t?: string; at?: number }) : null;
    return o?.t && o.at && Date.now() - o.at < 6 * 3600_000 ? o.t : null; // a token older than 6 hours is not an interview in progress
  } catch { return null; }
};
const clearToken = (id: string) => { try { sessionStorage.removeItem(tokenKey(id)); localStorage.removeItem(tokenKey(id)); } catch { /* no storage */ } };
const joinTokenKey = (id: string) => `join-token:${id}`; // set by /interview/join/[id]/[token]

export function RoomClient({ id }: { id: string }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [info, setInfo] = useState<Info | null>(null);
  const firstName = (info?.candidateName ?? "").trim().split(/\s+/)[0] || "there";
  const [error, setError] = useState<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [rejoin, setRejoin] = useState(false);
  const [code, setCode] = useState("");
  const [joinToken, setJoinToken] = useState<string | null>(null); // emailed-link token (booked interviews)
  const [agreed, setAgreed] = useState(false);
  const [mode, setMode] = useState<"video" | "voice">("video");
  const [question, setQuestion] = useState<Q | null>(null);
  const [answer, setAnswer] = useState("");
  const [remaining, setRemaining] = useState(0);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [aiCaption, setAiCaption] = useState("");
  const [youCaption, setYouCaption] = useState("");
  const [captionsOn, setCaptionsOn] = useState(true);
  const [listening, setListening] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pendingSave, setPendingSave] = useState(false);
  const [warnings, setWarnings] = useState(0);
  const [recording, setRecording] = useState(false);
  const [banner, setBanner] = useState<{ text: string; n: number } | null>(null);
  const [maxWarn, setMaxWarn] = useState<number>(RULES.maxWarnings);
  const [focused, setFocused] = useState(true);
  const [shareOn, setShareOn] = useState<boolean | null>(null); // null until the candidate shares; only asked when HR requires it
  const [warnNote, setWarnNote] = useState<{ n: number; max: number; label: string } | null>(null);
  const sttRef = useRef<SttToken | null>(null); // Speechmatics token, when the server has a key; else the browser recognizer is used
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const uploadChainRef = useRef<Promise<void>>(Promise.resolve());
  const [toast, setToast] = useState<{ text: string; tone: "warn" | "info" } | null>(null);
  const [needFullscreen, setNeedFullscreen] = useState(false);
  const [endInfo, setEndInfo] = useState<{ status: string; reason?: string } | null>(null);
  const [now, setNow] = useState(0); // set after mount (Date.now() can't run during prerender)
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [devices, setDevices] = useState<DeviceLists>({ cameras: [], mics: [], speakers: [] });
  const [camId, setCamId] = useState("");
  const [micId, setMicId] = useState("");
  const [spkId, setSpkId] = useState("");
  const [aiVolume, setAiVolume] = useState(1);
  const [quality, setQuality] = useState<Quality>("good");
  const [rtt, setRtt] = useState<number | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const readyRes = useRef<SetupResult | null>(null);
  const [startExpired, setStartExpired] = useState(false);
  const [rtcState, setRtcState] = useState<"off" | "connecting" | "live" | "reconnecting" | "unavailable">("off");
  const [sttMissing, setSttMissing] = useState(false); // browser has no speech recognition → typed-answer fallback

  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [showCriteria, setShowCriteria] = useState(false);
  const [showCaps, setShowCaps] = useState(true);
  const [notHeard, setNotHeard] = useState(false);
  const retriesRef = useRef(0);
  const limitRef = useRef(60);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tokenRef = useRef<string | null>(null);
  // The answer being given is saved on the server as it is spoken or typed, so a half answer still counts if the interview ends early.
  const draftSent = useRef("");
  useEffect(() => {
    if (phase !== "interview" || !question || !answer.trim() || draftSent.current === `${question.id}:${answer}`) return;
    const t = setTimeout(() => {
      if (!tokenRef.current) return;
      draftSent.current = `${question.id}:${answer}`;
      void fetch(`/api/interviews/${id}/draft`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-session-token": tokenRef.current },
        body: JSON.stringify({ questionId: question.id, text: answer, typedChars: typedRef.current, pastedChars: pastedRef.current }),
      }).catch(() => {});
    }, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer, question, phase]);
  const phaseRef = useRef<Phase>("loading");
  const modeRef = useRef<"video" | "voice">("video");
  const camOnRef = useRef(true);
  const typedRef = useRef(0);
  const pastedRef = useRef(0);
  const recRef = useRef<ReturnType<typeof makeRecognizer>>(null);
  const listeningRef = useRef(false);
  const finalTextRef = useRef("");
  const submitRef = useRef<() => void>(() => {});
  const offlineSince = useRef<number | null>(null);
  const aiVolumeRef = useRef(1);
  const pendingRef = useRef(false);
  const rtcRef = useRef<RtcHandle | null>(null);
  const avatarRef = useRef<AvatarHandle | null>(null);
  const [soundBlocked, setSoundBlocked] = useState(false); // the browser is holding back her voice until a click
  const [facePic, setFacePic] = useState<string | null>(null); // still of the Tavus interviewer, shown until her video is live
  const [avatarState, setAvatarState] = useState<"connecting" | "ready" | "fallback">("connecting"); // for the "getting ready" check screen
  const [headEl, setHeadEl] = useState<HTMLElement | null>(null); // the 3D interviewer (TalkingHead), when it is loaded
  const [avatarStream, setAvatarStream] = useState<MediaStream | null>(null); // the Tavus video interviewer, when it is connected
  const rtcLiveRef = useRef(false);
  const settingsOpenRef = useRef(false);
  const silenceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startListeningRef = useRef<() => void>(() => {});
  const introDoneRef = useRef(false);
  const warmTriesRef = useRef(0);
  const endInterviewRef = useRef<() => Promise<void>>(async () => {});
  const aliveRef = useRef(true); // false once the room is closed: a face that connects late must be closed again
  const closingRef = useRef(false); // the goodbye is being spoken: no reconnect or report may cut it off
  const submittingRef = useRef(false);
  const ackedRef = useRef("");
  const pendingFirstRef = useRef<{ q: Q; remaining?: number } | null>(null); // the real first question, asked after the warm-up chat

  phaseRef.current = phase;
  modeRef.current = mode;
  camOnRef.current = camOn;
  aiVolumeRef.current = aiVolume;
  pendingRef.current = pendingSave;
  settingsOpenRef.current = settingsOpen;
  rtcLiveRef.current = rtcState === "live";

  // the interviewer's voice asks the server for audio with this interview's session token (falls back to the browser voice)
  useEffect(() => {
    setVoiceSession({ id, token: () => tokenRef.current });
    return () => setVoiceSession(null);
  }, [id]);

  /* ---------- load ---------- */
  useEffect(() => {
    fetch(`/api/interviews/${id}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "Interview not found.");
        setInfo(d);
        setJoinToken(sessionStorage.getItem(joinTokenKey(id)));
        const demoCode = sessionStorage.getItem(`demo-code:${id}`); // set by the /demo page: fill in the room's access code
        if (demoCode) setCode(demoCode.replace(/\D/g, "").slice(0, 6));
        if (d.status === "completed" || d.status === "terminated") {
          setEndInfo({ status: d.status, reason: d.endReason });
          setPhase("ended");
        } else if (d.status === "in_progress") {
          const saved = loadToken(id);
          if (saved) {
            tokenRef.current = saved;
            setRejoin(true);
            setPhase("setup");
          } else {
            setError("This interview is already running in another browser. Only one session is allowed.");
            setPhase("error");
          }
        } else if (d.status === "expired") {
          setError("This interview slot has expired. Please book a new slot.");
          setPhase("error");
        } else setPhase("lobby");
      })
      .catch((e) => {
        setError(e.message);
        setPhase("error");
      });
  }, [id]);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);

  // Her welcome is made while the candidate reads the guidelines, so she starts talking the moment the interview starts.
  useEffect(() => {
    if (!info) return;
    const w = welcomeText(info.candidateName.trim().split(/\s+/)[0] || "there", info.jobTitle ?? "this role", info.round ?? "technical");
    if (avatarMode === "simli") return; // her voice is made right after Start (startNow), when the session token exists
    if (avatarState !== "ready") return;
    (avatarRef.current as { prefetch?: (t: string) => void } | null)?.prefetch?.(w);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarState, info]);

  useEffect(() => {
    if (phase === "lobby" || phase === "setup" || phase === "ready") void preloadHead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => {
    onSoundBlocked(setSoundBlocked);
    return () => onSoundBlocked(null);
  }, []);

  useEffect(() => {
    if (avatarMode === "simli") {
      // her own face (a still taken from the live video the last time), never another person's photo
      window.setTimeout(() => { try { setFacePic(localStorage.getItem("simliFace")); } catch { /* no storage */ } }, 0);
      return;
    }
    fetch("/api/avatar/preview").then((r) => r.json()).then((d: { image?: string | null }) => setFacePic(d.image ?? null)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  // Close the live face when the tab is closed or refreshed: a session left open counts against the Simli limit.
  useEffect(() => {
    const bye = () => void avatarRef.current?.leave().catch(() => {});
    window.addEventListener("pagehide", bye);
    return () => window.removeEventListener("pagehide", bye);
  }, []);

  // Stop camera/mic/voice when leaving the page.
  useEffect(
    () => () => {
      rtcRef.current?.close().catch(() => {});
      setAvatarVoice(null);
      avatarRef.current?.leave().catch(() => {});
      stopStream(streamRef.current);
      recRef.current?.stop();
      stopVoice();
    },
    [],
  );

  const attachVideo = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el && streamRef.current) {
      el.srcObject = streamRef.current;
      el.play().catch(() => {});
    }
  }, []);

  function refreshVideo() {
    const v = videoRef.current;
    if (v && streamRef.current) {
      v.srcObject = new MediaStream(streamRef.current.getVideoTracks());
      v.play().catch(() => {});
    }
  }

  /* ---------- violations ---------- */
  const finish = useCallback(
    (status: string, reason?: string) => {
      stopListening();
      stopVoice();
      stopRecording(); // flushes the last chunk before the camera is released
      setAvatarVoice(null);
      void avatarRef.current?.leave().catch(() => {}); // close the live face now, not when the feedback screen is closed
      avatarRef.current = null;
      rtcRef.current?.close().catch(() => {}); // leave the LiveKit room
      rtcRef.current = null;
      setRtcState("off");
      stopStream(streamRef.current); // release camera + microphone
      streamRef.current = null;
      clearToken(id);
      sessionStorage.removeItem(joinTokenKey(id));
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      setEndInfo({ status, reason });
      setPhase("ended");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id],
  );

  const report = useCallback(
    async (type: ProctorEventType, detail?: string, durationSec?: number) => {
      if (phaseRef.current !== "interview" || !tokenRef.current) return;
      // Tell the candidate at once; the server's count follows a moment later.
      if (INSTANT_WARN.has(type)) setBanner((b) => ({ text: `${EVENT_LABEL[type]}. This is recorded.`, n: b?.n ?? 0 }));
      try {
        const r = await fetch(`/api/interviews/${id}/events`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-session-token": tokenRef.current },
          body: JSON.stringify({ type, detail, durationSec }),
        });
        const d = await r.json();
        if (d.terminated) return finish("terminated", d.reason);
        if (typeof d.warnings === "number") setWarnings(d.warnings);
        if (typeof d.maxWarnings === "number") setMaxWarn(d.maxWarnings);
        if (d.counted) {
          setBanner({ text: d.message ?? d.label, n: d.warnings });
          // the big notice is only for the last warning before the policy is applied
          if (d.warnings >= (d.maxWarnings ?? RULES.maxWarnings) - 1) setWarnNote({ n: d.warnings, max: d.maxWarnings ?? RULES.maxWarnings, label: d.label });
        }
      } catch {
        /* offline — the connection monitor handles it */
      }
    },
    [id, finish],
  );

  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 12000);
    return () => clearTimeout(t);
  }, [banner]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  /* ---------- join (from device setup) ---------- */
  /** Device check passed: new candidates see the Start screen first; a rejoin goes straight back in. */
  async function onJoin(r: SetupResult): Promise<boolean> {
    if (rejoin) return startNow(r);
    readyRes.current = r;
    setSetupError(null);
    setPhase("ready");
    return true;
  }

  function expireReady() {
    stopStream(readyRes.current?.stream ?? null);
    readyRes.current?.screen?.getTracks().forEach((t) => t.stop());
    readyRes.current = null;
    setStartExpired(true);
  }

  async function startNow(r: SetupResult): Promise<boolean> {
    setSetupError(null);
    if (r.screen) watchShare(r.screen); // shared in the device check, so the room does not ask again
    try {
      let d: { token?: string; question: Q; remainingSec?: number; interview: Info; error?: string };
      if (rejoin) {
        const res = await fetch(`/api/interviews/${id}/resume`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-session-token": tokenRef.current ?? "" },
          body: JSON.stringify({ offlineSec: 0 }),
        });
        d = await res.json();
        if (!res.ok) throw new Error(d.error ?? "Could not rejoin.");
      } else {
        const res = await fetch(`/api/interviews/${id}/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessCode: code, joinToken: joinToken ?? undefined, systemCheck: r.checks, mode: r.mode }),
        });
        d = await res.json();
        if (!res.ok) throw new Error(d.error ?? "Could not start the interview.");
        tokenRef.current = d.token!;
        saveToken(id, d.token!);
      }
      streamRef.current = r.stream;
      setMode(d.interview.mode ?? r.mode);
      setCamOn(r.mode === "video" && r.stream.getVideoTracks().length > 0);
      setMicOn(true);
      setCamId(r.cameraId ?? "");
      setMicId(r.micId ?? "");
      setSpkId(r.speakerId ?? "");
      setWarnings(d.interview.warnings);
      mergeInfo(d.interview); // the real start time, so "Interview left" counts from the server start
      listDevices().then(setDevices).catch(() => {});
      setPhase("interview");
      phaseRef.current = "interview";
      // Her welcome and the first question are made now, while the face connects (the earlier try at room load had no session token yet)
      void import("@/lib/headAvatar").then(({ getSpeech }) => {
        const tk = () => tokenRef.current;
        void getSpeech(id, tk, welcomeText(((info?.candidateName ?? d.interview?.candidateName ?? "") as string).trim().split(/\s+/)[0] || "there", info?.jobTitle ?? d.interview?.jobTitle ?? "this role", (info?.round ?? d.interview?.round ?? "technical"))).catch(() => {});
        if (d.question?.text) void getSpeech(id, tk, d.question.text).catch(() => {});
        void getSpeech(id, tk, readyText(((info?.candidateName ?? d.interview?.candidateName ?? "") as string).trim().split(/\s+/)[0] || "there")).catch(() => {});
      });
      // The video interviewer must be connected before she speaks (about 10 s); only if it is very slow does the plain voice take over.
      if (avatarMode !== "none") {
        setAiSpeaking(true);
        setAiCaption("Connecting to your interviewer…");
        setAvatarState("connecting");
        await Promise.race([avatarMode === "head" ? preloadHead() : avatarMode === "simli" ? startSimli() : startAvatar(0), new Promise((res) => setTimeout(res, avatarMode === "head" ? 15000 : avatarMode === "simli" ? 60000 : 30000))]);
      }
      if (!avatarRef.current) setAvatarState("fallback"); // no video interviewer: she is heard through the normal voice
      ask(d.question, d.remainingSec);
      startRecording(r.stream);
      loadSttToken();
      startRtc(0);
      return true;
    } catch (e) {
      setSetupError(e instanceof Error ? e.message : "Could not join.");
      return false;
    }
  }

  /* ---------- Tavus video interviewer (lip-synced face + voice); the photo and voice stay as the fallback ---------- */
  // "head" (default) = the free 3D interviewer in this browser, "tavus" = Tavus video, "none" = her picture + the normal voice
  const avatarMode = process.env.NEXT_PUBLIC_AVATAR === "tavus" || process.env.NEXT_PUBLIC_AVATAR === "none" || process.env.NEXT_PUBLIC_AVATAR === "simli" ? process.env.NEXT_PUBLIC_AVATAR : "head";
  const headPromise = useRef<Promise<void> | null>(null);
  /** Loads the 3D interviewer. Started while the candidate reads the guidelines, so it is ready when they join. */
  function preloadHead(force = false) {
    if ((avatarMode !== "head" && !force) || headPromise.current) return headPromise.current;
    headPromise.current = import("@/lib/headAvatar")
      .then(({ createHead }) => createHead(id, () => tokenRef.current))
      .then((hd) => {
        avatarRef.current = hd.handle;
        setAvatarVoice(hd.handle);
        setHeadEl(hd.el);
        setAvatarState("ready");
      })
      .catch(() => {});
    return headPromise.current;
  }
  /** The Simli live face. If it cannot start in time, the free 3D interviewer takes over so the interview never waits. */
  async function startSimli() {
    const { createSimli } = await import("@/lib/simliAvatar");
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const sm = await createSimli(id, () => tokenRef.current);
        if (!aliveRef.current || phaseRef.current === "ended") { await sm.handle.leave().catch(() => {}); return; }
        avatarRef.current = sm.handle;
        setAvatarVoice(sm.handle);
        setAvatarStream(sm.stream);
        setAvatarState("ready");
        // keep a still of her face for the next "getting ready" screen
        window.setTimeout(() => {
          try {
            const v = sm.video;
            if (!v || !v.videoWidth) return;
            const c = document.createElement("canvas");
            c.width = 240; c.height = 240;
            const s = Math.min(v.videoWidth, v.videoHeight);
            c.getContext("2d")?.drawImage(v, (v.videoWidth - s) / 2, 0, s, s, 0, 0, 240, 240);
            localStorage.setItem("simliFace", c.toDataURL("image/jpeg", 0.8));
          } catch { /* ignore */ }
        }, 2500);
        return;
      } catch (e) {
        console.warn("[Simli interviewer] could not start, trying again:", e);
        await new Promise((res) => setTimeout(res, 800 * (attempt + 1)));
      }
    }
  }
  async function startAvatar(attempt: number) {
    if (!tokenRef.current || phaseRef.current === "ended") return;
    try {
      const res = await fetch(`/api/interviews/${id}/avatar`, { method: "POST", headers: { "x-session-token": tokenRef.current } });
      if (!res.ok) return; // 501 = not set up: keep the photo + voice
      const d = (await res.json()) as { url: string; conversationId: string };
      await avatarRef.current?.leave().catch(() => {});
      const h = await connectAvatar(d.url, d.conversationId, {
        onStream: setAvatarStream,
        onState: (st) => {
          if (st !== "lost" || avatarRef.current !== h2.current) return;
          setAvatarVoice(null); // voice takes over at once
          if (phaseRef.current === "interview" && attempt < 3) setTimeout(() => startAvatar(attempt + 1), 2500 * (attempt + 1));
        },
      });
      h2.current = h;
      avatarRef.current = h;
      setAvatarVoice(h);
      setAvatarState("ready");
    } catch {
      if (phaseRef.current === "interview" && attempt < 3) setTimeout(() => startAvatar(attempt + 1), 2500 * (attempt + 1));
    }
  }
  const h2 = useRef<AvatarHandle | null>(null);

  /* ---------- LiveKit real-time media (camera + mic relayed to the hiring team) ---------- */
  async function startRtc(attempt: number) {
    if (!streamRef.current || !tokenRef.current || phaseRef.current !== "interview") return;
    setRtcState(attempt ? "reconnecting" : "connecting");
    try {
      const handle = await joinRtc(id, tokenRef.current, streamRef.current, {
        onQuality: (q) => setQuality(q),
        onReconnecting: () => setRtcState("reconnecting"),
        onReconnected: () => setRtcState("live"),
        onDropped: () => {
          rtcRef.current = null;
          setRtcState("reconnecting");
          if (attempt < 5) setTimeout(() => startRtc(attempt + 1), 2000 * (attempt + 1));
          else setRtcState("unavailable");
        },
      });
      if (phaseRef.current !== "interview") return handle?.close();
      rtcRef.current = handle;
      setRtcState(handle ? "live" : "off");
      if (handle) {
        // Mirror the current mute / camera state.
        if (!streamRef.current.getAudioTracks()[0]?.enabled) handle.setEnabled("audio", false);
        if (!streamRef.current.getVideoTracks()[0]?.enabled) handle.setEnabled("video", false);
      }
    } catch {
      if (attempt < 5) setTimeout(() => startRtc(attempt + 1), 2000 * (attempt + 1));
      else {
        setRtcState("unavailable");
        setToast({ text: "Live video link unavailable — your interview continues normally.", tone: "info" });
      }
    }
  }

  /** Only when HR requires it: the candidate shares their screen through the browser's own permission prompt. */
  function watchShare(ds: MediaStream) {
    const track = ds.getVideoTracks()[0];
    setShareOn(true);
    track.addEventListener("ended", () => {
      setShareOn(false);
      report("screen_share_stopped", "screen sharing ended or was revoked");
    });
  }
  async function shareScreen() {
    try {
      watchShare(await navigator.mediaDevices.getDisplayMedia({ video: true }));
    } catch {
      setToast({ text: "Screen sharing was not allowed. This interview needs it.", tone: "warn" });
    }
  }

  function ask(q: Q, remainingSec?: number, ack?: string) {
    setQuestion(q);
    setAnswer("");
    setYouCaption("");
    finalTextRef.current = "";
    typedRef.current = 0;
    pastedRef.current = 0;
    setRemaining(remainingSec ?? q.timeLimitSec);
    limitRef.current = Math.max(remainingSec ?? q.timeLimitSec, q.timeLimitSec);
    retriesRef.current = 0;
    setNotHeard(false);
    setAiSpeaking(true);
    setAiCaption("");
    stopListening();
    // The first time: a proper welcome (who she is, how the interview works) and "Are you ready?"; the first question waits for the answer.
    const first = !introDoneRef.current && !rejoin && q.kind !== "follow_up";
    introDoneRef.current = true;
    if (first) {
      pendingFirstRef.current = { q, remaining: remainingSec };
      (avatarRef.current as Prefetcher | null)?.prefetch?.(readyText(firstName)); // her "Great, let's get started" and the first question are made while she welcomes the candidate
      (avatarRef.current as Prefetcher | null)?.prefetch?.(q.text);
      warmTriesRef.current = 0;
      const hi: Q = { ...q, id: "warmup", kind: "warmup", number: 0, timeLimitSec: 40, text: welcomeText(firstName, info?.jobTitle ?? "this role", info?.round ?? "technical") };
      setQuestion(hi);
      setRemaining(40);
      limitRef.current = 40;
      speak(hi.text, () => setAiSpeaking(false), { volume: aiVolumeRef.current, onProgress: setAiCaption });
      return;
    }
    void ack;
    const pf = avatarRef.current as Prefetcher | null;
    const lead = "";
    if (q.upcoming) pf?.prefetch?.(q.upcoming); // the next question is made while the candidate answers this one
    q.more?.forEach((t) => pf?.prefetch?.(t)); // and the ones after it, so every question is ready when it is asked
    speak(`${lead}${q.text}`, () => setAiSpeaking(false), { volume: aiVolumeRef.current, onProgress: setAiCaption });
  }

  /* ---------- hands-free: listen as soon as the AI stops talking ---------- */
  startListeningRef.current = startListening;
  useEffect(() => {
    if (phase !== "interview" || !question || aiSpeaking || submitting || sttMissing || pendingSave) return;
    const t = setTimeout(() => {
      if (!listeningRef.current) startListeningRef.current();
    }, 500);
    return () => clearTimeout(t);
  }, [phase, question, aiSpeaking, submitting, sttMissing, pendingSave]);

  /* ---------- per-question timer ---------- */
  useEffect(() => {
    if (phase !== "interview" || !question || aiSpeaking) return;
    const t = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(t);
  }, [phase, question, aiSpeaking]);

  // Time is up: send the answer. If that did not go through (busy, network), try again every 5 s instead of staying at 0:00 forever.
  useEffect(() => {
    if (phase !== "interview" || !question || aiSpeaking || remaining > 0) return;
    submitRef.current();
    const t = setInterval(() => submitRef.current(), 5000);
    return () => clearInterval(t);
  }, [phase, question, aiSpeaking, remaining]);

  // The candidate's clock for a question starts when she has finished asking it (the server counts from the same moment).
  useEffect(() => {
    if (phase !== "interview" || !question || aiSpeaking || !tokenRef.current) return;
    if (question.id === "warmup" || question.id === "closing" || ackedRef.current === question.id) return;
    ackedRef.current = question.id;
    void fetch(`/api/interviews/${id}/ack`, { method: "POST", headers: { "Content-Type": "application/json", "x-session-token": tokenRef.current }, body: JSON.stringify({ questionId: question.id }) }).catch(() => {});
  }, [phase, question, aiSpeaking, id]);

  // Total time is over (plus a minute's grace): the interview ends by itself.
  useEffect(() => {
    if (phase !== "interview" || !info?.startedAt) return;
    const t = setInterval(() => {
      if (closingRef.current) return;
      if (Date.now() > new Date(info.startedAt as string).getTime() + (info.durationMin + 1) * 60_000) void endInterviewRef.current();
    }, 5000);
    return () => clearInterval(t);
  }, [phase, info?.startedAt, info?.durationMin]);

  /* ---------- voice answer + candidate captions ---------- */
  function startListening() {
    if (!micOn) return setToast({ text: "Unmute your microphone first.", tone: "info" });
    const sm = sttRef.current && streamRef.current ? makeSpeechmaticsRecognizer(streamRef.current, sttRef.current, (w) => report("other_voice", `a second voice spoke ${w} words`)) : null;
    const rec = sm ?? makeRecognizer();
    if (!rec) return setSttMissing(true);
    recRef.current = rec;
    finalTextRef.current = answer ? answer.trimEnd() + " " : "";
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          finalTextRef.current += r[0].transcript.trim() + " ";
          typedRef.current += r[0].transcript.length; // spoken text counts as own input
        } else interim += r[0].transcript;
      }
      setAnswer(finalTextRef.current + interim);
      setNotHeard(false);
      setYouCaption((interim || finalTextRef.current).trim().split(" ").slice(-18).join(" "));
      // Candidate stopped talking for a few seconds → submit the answer and move on.
      if (silenceRef.current) clearTimeout(silenceRef.current);
      const spokenWords = (finalTextRef.current + interim).trim().split(/\s+/).filter(Boolean).length;
      silenceRef.current = setTimeout(() => {
        if (finalTextRef.current.trim().length > 0) submitRef.current(); // even a very short answer is sent, so she never waits for the timer
      }, silenceFor(spokenWords, finalTextRef.current + interim));
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed") setToast({ text: "Microphone permission was denied for voice typing.", tone: "info" });
    };
    rec.onend = () => {
      if (recRef.current === rec && listeningRef.current) {
        try {
          rec.start();
        } catch {
          /* already started */
        }
      }
    };
    listeningRef.current = true;
    setListening(true);
    rec.start();
  }
  function stopListening() {
    if (silenceRef.current) clearTimeout(silenceRef.current);
    listeningRef.current = false;
    setListening(false);
    recRef.current?.stop();
    recRef.current = null;
  }

  /* ---------- controls ---------- */
  function toggleMic() {
    const t = streamRef.current?.getAudioTracks()[0];
    if (!t) return;
    const next = !micOn;
    t.enabled = next;
    setMicOn(next);
    rtcRef.current?.setEnabled("audio", next).catch(() => {});
    if (!next) {
      stopListening();
      report("mic_off", "muted by candidate");
    }
  }

  async function toggleCamera() {
    if (mode === "voice") return;
    const t = streamRef.current?.getVideoTracks()[0];
    if (camOn) {
      if (!confirm("Turning off your camera is recorded as a proctoring warning. Turn it off?")) return;
      if (t) t.enabled = false;
      setCamOn(false);
      rtcRef.current?.setEnabled("video", false).catch(() => {});
      report("camera_off", "turned off by candidate");
    } else {
      if (t && t.readyState === "live") t.enabled = true;
      else await switchCamera(camId);
      setCamOn(true);
      refreshVideo();
      rtcRef.current?.setEnabled("video", true).catch(() => {});
    }
  }

  async function switchCamera(deviceId: string) {
    try {
      const t = await getCamera(deviceId || undefined);
      if (isVirtualCamera(t.label)) {
        t.stop();
        report("virtual_camera", t.label);
        return;
      }
      if (streamRef.current) swapTrack(streamRef.current, t);
      await rtcRef.current?.replace(t).catch(() => {});
      setCamId(deviceId);
      refreshVideo();
    } catch (e) {
      setToast({ text: mediaErrorMessage(e, "camera").message, tone: "warn" });
    }
  }

  async function switchMic(deviceId: string) {
    try {
      const t = await getMic(deviceId || undefined);
      t.enabled = micOn;
      if (streamRef.current) swapTrack(streamRef.current, t);
      await rtcRef.current?.replace(t).catch(() => {});
      setMicId(deviceId);
      if (listeningRef.current) {
        stopListening();
        startListening();
      }
    } catch (e) {
      setToast({ text: mediaErrorMessage(e, "microphone").message, tone: "warn" });
    }
  }

  // A device unplugged mid-interview → fall back to another one automatically.
  useEffect(() => {
    if (phase !== "interview") return;
    const onChange = async () => {
      const d = await listDevices().catch(() => null);
      if (!d) return;
      setDevices(d);
      const vt = streamRef.current?.getVideoTracks()[0];
      const at = streamRef.current?.getAudioTracks()[0];
      if (mode === "video" && camOnRef.current && (!vt || vt.readyState === "ended") && d.cameras[0]) {
        setToast({ text: "Camera disconnected — switching to another camera.", tone: "info" });
        switchCamera(d.cameras[0].deviceId);
      }
      if ((!at || at.readyState === "ended") && d.mics[0]) {
        setToast({ text: "Microphone disconnected — switching to another microphone.", tone: "info" });
        switchMic(d.mics[0].deviceId);
      }
    };
    navigator.mediaDevices.addEventListener("devicechange", onChange);
    return () => navigator.mediaDevices.removeEventListener("devicechange", onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, mode]);

  /* ---------- submit (with retry while offline) ---------- */
  /** No usable answer: the AI says it did not get it and asks again (twice at most), instead of scoring 0. */
  function askAgain() {
    retriesRef.current += 1;
    stopListening();
    setAnswer("");
    setYouCaption("");
    finalTextRef.current = "";
    typedRef.current = 0;
    pastedRef.current = 0;
    limitRef.current = 60;
    setRemaining(60);
    setNotHeard(true);
    setAiSpeaking(true);
    setAiCaption("");
    const msg = retriesRef.current === 1 ? "Sorry, I didn't get your answer. Could you please repeat it?" : "I still couldn't hear you. Please check your microphone, and answer once more.";
    speak(msg, () => setAiSpeaking(false), { volume: aiVolumeRef.current, onProgress: setAiCaption });
  }

  /** Better speech-to-text (Speechmatics) when the server has a key; refreshed before the token expires. */
  function loadSttToken() {
    if (!tokenRef.current) return;
    fetch(`/api/interviews/${id}/stt-token`, { method: "POST", headers: { "x-session-token": tokenRef.current } })
      .then((r) => r.json())
      .then((d) => {
        sttRef.current = d.enabled ? { jwt: d.jwt, url: d.url, language: d.language } : null;
        if (d.enabled) setTimeout(loadSttToken, 50 * 60_000);
      })
      .catch(() => {
        sttRef.current = null;
      });
  }

  /* ---------- recording: camera + voice are saved on the server while the interview runs ---------- */
  function startRecording(stream: MediaStream) {
    if (mediaRecRef.current || typeof MediaRecorder === "undefined") return;
    const hasVideo = stream.getVideoTracks().length > 0 && modeRef.current !== "voice";
    const types = hasVideo ? ["video/webm;codecs=vp8,opus", "video/webm"] : ["audio/webm;codecs=opus", "audio/webm"];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t));
    try {
      const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 700_000, audioBitsPerSecond: 64_000 });
      rec.ondataavailable = (e) => {
        if (!e.data.size) return;
        // chunks are sent one after another so the file on the server stays in order
        uploadChainRef.current = uploadChainRef.current.then(async () => {
          for (let attempt = 0; attempt < 4; attempt++) {
            try {
              const r = await fetch(`/api/interviews/${id}/recording`, { method: "POST", headers: { "x-session-token": tokenRef.current ?? "" }, body: e.data });
              if (r.ok || r.status === 413 || r.status === 401) return;
            } catch {
              /* offline: try again */
            }
            await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
          }
        });
      };
      rec.start(5000);
      mediaRecRef.current = rec;
      setRecording(true);
    } catch {
      setRecording(false);
    }
  }

  function stopRecording() {
    const rec = mediaRecRef.current;
    mediaRecRef.current = null;
    setRecording(false);
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    }
  }

  /** The candidate asked to repeat / explain the question: the AI answers it and listens again on the same question. */
  function clarifyReply(say: string) {
    stopListening();
    setAnswer("");
    setYouCaption("");
    finalTextRef.current = "";
    typedRef.current = 0;
    pastedRef.current = 0;
    limitRef.current += 45;
    setRemaining((r) => r + 45);
    setNotHeard(false);
    setAiSpeaking(true);
    setAiCaption("");
    speak(say || (question?.text ?? ""), () => setAiSpeaking(false), { volume: aiVolumeRef.current, onProgress: setAiCaption });
  }

  /** "Repeat question" button: says the current question again. */
  function repeatQuestion() {
    if (!question || submitting) return;
    stopListening();
    setAiSpeaking(true);
    setAiCaption("");
    speak(question.text, () => setAiSpeaking(false), { volume: aiVolumeRef.current, onProgress: setAiCaption });
  }

  /** The AI says the full closing message; only after she has finished speaking does the interview room close. */
  function closeInterview(last: Q, reason?: string) {
    closingRef.current = true;
    const bye: Q = { ...last, id: "closing", kind: "closing", number: 0, timeLimitSec: 600, text: closingText(firstName) };
    setQuestion(bye);
    setAnswer("");
    setYouCaption("");
    finalTextRef.current = "";
    setRemaining(600);
    limitRef.current = 600;
    setAiSpeaking(true);
    setAiCaption("");
    stopListening();
    speak(
      bye.text,
      () => {
        setAiSpeaking(false);
        // Closing message finished: now the server completes the session (saves it, evaluates, notifies HR).
        void sendEnd(tokenRef.current, JSON.stringify({ completed: true }));
        finish("completed", reason);
      },
      { volume: aiVolumeRef.current, onProgress: setAiCaption },
    );
  }

  async function submit() {
    if (!question || submitting || submittingRef.current || !tokenRef.current) return;
    if (question.id === "warmup" && pendingFirstRef.current) {
      // The welcome is not scored or sent to the server. "Ready?": yes → start; not ready or silence → give them a moment, then ask again.
      stopListening();
      const reply = answer.trim();
      const said = (re: RegExp) => re.test(reply);
      const yes = said(/\b(yes|yeah|yep|yup|ready|sure|okay|ok|go ahead|let'?s (go|start)|start|proceed|of course|absolutely)\b/i);
      const no = said(/\b(no|not yet|not ready|wait|hold on|one (min|minute|moment)|give me|later|hang on|just a (min|minute|moment|sec|second))\b/i);
      if (!yes || (no && !said(/\b(yes|yeah|yep|ready|sure|go ahead)\b/i))) {
        // No clear "yes": never start the questions. Ask politely (and whether they need a moment), then keep waiting.
        warmTriesRef.current += 1;
        const msg = !reply
          ? "I couldn't hear you. Are you ready to start your interview?"
          : no
            ? "No problem at all. Take a moment. Just let me know when you're ready to begin."
            : "Sorry, I didn't catch that. Are you ready to start? Please say yes when you are.";
        setAnswer("");
        setYouCaption("");
        finalTextRef.current = "";
        setRemaining(40);
        limitRef.current = 40;
        setAiSpeaking(true);
        setAiCaption("");
        speak(msg, () => setAiSpeaking(false), { volume: aiVolumeRef.current, onProgress: setAiCaption });
        return;
      }
      const { q, remaining } = pendingFirstRef.current;
      pendingFirstRef.current = null;
      setAnswer("");
      setYouCaption("");
      finalTextRef.current = "";
      setAiSpeaking(true);
      setAiCaption("");
      speak(readyText(firstName), () => ask(q, remaining), { volume: aiVolumeRef.current, onProgress: setAiCaption }); // "Great, {name}! Let's get started…", then question 1
      return;
    }
    if (answer.trim().split(/\s+/).filter(Boolean).length < 3 && !/\d/.test(answer) && retriesRef.current < 1) return askAgain(); // asks once, then moves on
    stopListening();
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const r = await fetch(`/api/interviews/${id}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-session-token": tokenRef.current },
        body: JSON.stringify({ questionId: question.id, text: answer, typedChars: typedRef.current, pastedChars: pastedRef.current, retries: retriesRef.current }),
      });
      const d = await r.json().catch(() => ({} as Record<string, never>));
      setPendingSave(false);
      setReconnecting(false); // the server answered, so the connection is fine
      if (!r.ok) {
        if (d.status === "terminated" || d.status === "completed") finish(d.status);
        else if (r.status === 409 && d.question) ask(d.question); // the server is on another question (a lost reply): carry on from there
        else setToast({ text: d.error ?? "Could not submit.", tone: "warn" });
        return;
      }
      if (d.retry) {
        askAgain();
        return;
      }
      if (d.clarify) {
        clarifyReply(String(d.say ?? ""));
        return;
      }
      if (d.done) {
        mergeInfo(d.interview);
        if (d.interview?.status === "terminated") return finish("terminated", d.interview?.endReason);
        return closeInterview(question, d.interview?.endReason ?? d.reason);
      }
      else ask(d.question, undefined, d.ack);
    } catch {
      setPendingSave(true); // network error: retried automatically when the connection returns
      offlineSince.current ??= Date.now(); // so the next good ping runs recover(), which sends the answer again and clears the screen
      setReconnecting(true);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }
  submitRef.current = submit;
  endInterviewRef.current = endInterview;

  /** Keeps the final-submission details (company, submitted time) the server sends when the interview closes. */
  function mergeInfo(iv?: { companyName?: string | null; resultWithin?: string | null; submittedAt?: string | null; startedAt?: string | null }) {
    if (iv) setInfo((p) => (p ? { ...p, companyName: iv.companyName ?? p.companyName, resultWithin: iv.resultWithin ?? p.resultWithin, submittedAt: iv.submittedAt ?? p.submittedAt, startedAt: iv.startedAt ?? p.startedAt } : p));
  }

  /** Tells the server the session is over (retried if the network blips). Safe to repeat: the server completes it only once. */
  async function sendEnd(token: string | null, body: string) {
    if (!token) return;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const r = await fetch(`/api/interviews/${id}/end`, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", "x-session-token": token }, body });
        const d = await r.json().catch(() => ({}));
        if (r.ok) return mergeInfo(d.interview);
        if (d.interview?.status === "completed" || d.interview?.status === "terminated" || d.status === "completed" || d.status === "terminated") return;
      } catch {
        /* retry */
      }
      await new Promise((res) => setTimeout(res, 1500));
    }
  }

  async function endInterview() {
    if (closingRef.current) return;
    closingRef.current = true;
    setConfirmEnd(false);
    const token = tokenRef.current;
    if (!token) return finish("completed");
    const body = JSON.stringify(question && question.id !== "warmup" && question.id !== "closing" && answer.trim() ? { questionId: question.id, text: answer, typedChars: typedRef.current, pastedChars: pastedRef.current } : {});
    finish("completed"); // the feedback screen shows at once; the server is told in the background
    void sendEnd(token, body);
  }

  /* ---------- connection monitoring + reconnection ---------- */
  useEffect(() => {
    if (phase !== "interview") return;
    let fails = 0;
    let stopped = false;
    const recover = async () => {
      if (closingRef.current) { offlineSince.current = null; setReconnecting(false); return; }
      const offlineSec = offlineSince.current ? (Date.now() - offlineSince.current) / 1000 : 0;
      offlineSince.current = null;
      setReconnecting(false);
      try {
        const r = await fetch(`/api/interviews/${id}/resume`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-session-token": tokenRef.current ?? "" },
          body: JSON.stringify({ offlineSec }),
        });
        const d = await r.json();
        if (!r.ok) {
          if (d.status === "terminated" || d.status === "completed") finish(d.status);
          return;
        }
        setWarnings(d.interview.warnings);
        setToast({ text: `Reconnected after ${Math.round(offlineSec)}s.`, tone: "info" });
        if (pendingRef.current) submitRef.current();
        else if (d.question) setRemaining(d.remainingSec);
      } catch {
        /* next tick retries */
      }
    };
    const probe = async () => {
      const ms = await measureRtt(1, 5000);
      if (stopped) return;
      setRtt(ms);
      if (ms === null || !navigator.onLine) {
        fails += 1;
        setQuality("offline");
        if (fails >= 2 && !offlineSince.current) {
          offlineSince.current = Date.now() - 10_000;
          setReconnecting(true);
        }
      } else {
        if (!rtcLiveRef.current) setQuality(qualityFrom(ms));
        if (offlineSince.current) await recover();
        fails = 0;
      }
    };
    const t = setInterval(probe, 5000);
    probe();
    const off = () => {
      offlineSince.current ??= Date.now();
      setReconnecting(true);
      setQuality("offline");
    };
    const on = () => probe();
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      stopped = true;
      clearInterval(t);
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, [phase, id, finish]);

  /* ---------- proctoring monitors ---------- */
  useEffect(() => {
    if (phase !== "interview") return;
    const cleanups: (() => void)[] = [];
    const on = (target: Document | Window, ev: string, fn: (e: Event) => void) => {
      target.addEventListener(ev, fn);
      cleanups.push(() => target.removeEventListener(ev, fn));
    };

    let awayAt = 0; // when the candidate left the interview window (ms), 0 while they are here
    const left = (type: ProctorEventType) => {
      if (!awayAt) awayAt = Date.now();
      setFocused(false);
      report(type);
    };
    const back = () => {
      setFocused(true);
      if (!awayAt) return;
      const sec = Math.round((Date.now() - awayAt) / 1000);
      awayAt = 0;
      report("focus_returned", `back after ${sec}s`, sec);
    };
    on(document, "visibilitychange", () => (document.hidden ? left("tab_hidden") : back()));
    on(window, "blur", () => !settingsOpenRef.current && left("window_blur"));
    on(window, "focus", back);
    on(document, "copy", (e) => { e.preventDefault(); report("copy_attempt"); });
    on(document, "cut", (e) => { e.preventDefault(); report("copy_attempt"); });
    on(document, "paste", (e) => { e.preventDefault(); report("paste_attempt"); });
    on(document, "drop", (e) => { e.preventDefault(); report("paste_attempt", "drag & drop"); });
    on(document, "contextmenu", (e) => { e.preventDefault(); report("right_click"); });
    on(document, "keydown", (ev) => {
      const e = ev as KeyboardEvent;
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const devtools = e.key === "F12" || (mod && e.shiftKey && ["i", "j", "c", "k"].includes(k)) || (e.metaKey && e.altKey && ["i", "j", "c"].includes(k));
      const blocked = mod && ["c", "v", "x", "p", "s", "u", "f", "g", "h", "o", "t", "n", "w"].includes(k);
      if (devtools) {
        e.preventDefault();
        report("blocked_shortcut", "developer tools shortcut");
      } else if (blocked) {
        e.preventDefault();
        report(k === "v" ? "paste_attempt" : k === "c" || k === "x" ? "copy_attempt" : "blocked_shortcut", `${e.ctrlKey ? "Ctrl" : "Cmd"}+${k.toUpperCase()}`);
      } else if (e.key === "PrintScreen" || (e.metaKey && e.shiftKey && ["3", "4", "5", "s"].includes(k))) {
        report("screen_capture");
      }
    });
    on(document, "keyup", (ev) => (ev as KeyboardEvent).key === "PrintScreen" && report("screen_capture"));
    on(window, "beforeunload", (e) => {
      e.preventDefault();
      (e as BeforeUnloadEvent).returnValue = "";
    });

    const scr = window.screen as Screen & EventTarget & { isExtended?: boolean };
    if (typeof scr.isExtended === "boolean") {
      const onScr = () => scr.isExtended && report("multiple_screens");
      scr.addEventListener("change", onScr);
      cleanups.push(() => scr.removeEventListener("change", onScr));
    }

    const reported = new Set<string>();
    const mo = new MutationObserver(() => {
      const found = scanForExtensions().filter((f) => !reported.has(f));
      if (found.length) {
        found.forEach((f) => reported.add(f));
        // Extensions are allowed (no strike), but the candidate is told straight away.
        setBanner({ text: "A browser extension was detected. Please turn off extensions during the interview.", n: 0 });
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-gr-ext-installed", "data-new-gr-c-s-check-loaded", "data-lt-installed"] });
    cleanups.push(() => mo.disconnect());

    let devtoolsStrikes = 0;
    let darkStrikes = 0;
    let lastCamOff = 0;
    void loadFaceDetector(); // warm up the face model while the interview starts
    const iv = setInterval(async () => {
      if (devtoolsLikelyOpen()) {
        devtoolsStrikes += 1;
        if (devtoolsStrikes >= 2) report("devtools_open", `${window.outerWidth - window.innerWidth}x${window.outerHeight - window.innerHeight}px viewport gap`);
      } else devtoolsStrikes = 0;

      if (modeRef.current === "voice") return; // HR-approved voice-only: no camera checks
      const vt = streamRef.current?.getVideoTracks()[0];
      if (!camOnRef.current || !vt || vt.readyState === "ended" || !vt.enabled || vt.muted) {
        const why = !camOnRef.current ? "camera still off" : vt?.muted ? "camera muted by system" : "camera stopped";
        if (lastCamOff === 0) {
          lastCamOff = Date.now();
          if (camOnRef.current) report("camera_off", why); // turning it off yourself was already reported
        } else if (Date.now() - lastCamOff > 60_000) {
          lastCamOff = Date.now();
          report("camera_off", why); // reminder strike every minute while the camera stays off
        }
        return;
      }
      lastCamOff = 0;
      if (isVirtualCamera(vt.label)) return report("virtual_camera", vt.label);
      if (videoRef.current && canvasRef.current) {
        const b = frameBrightness(videoRef.current, canvasRef.current);
        if (b !== null && b < 20) {
          darkStrikes += 1;
          if (darkStrikes === 2) report("camera_off", "camera covered / image black");
        } else darkStrikes = 0;
      }
    }, 5000);
    cleanups.push(() => clearInterval(iv));

    // Face check every second (BlazeFace in the browser). Nobody in view for 6 s, or a second person in view for 4 s, is a warning;
    // it repeats every 20 s while it goes on. A hint is shown at 3 s so a quick glance away does not cost a warning.
    let absent = 0;
    let away = 0;
    let crowd = 0;
    const faceIv = setInterval(async () => {
      if (modeRef.current === "voice" || !camOnRef.current || !videoRef.current) return;
      const f = await readFaces(videoRef.current);
      if (f === null) return;
      const n = f.n;
      if (n === 1) {
        absent = 0;
        crowd = 0;
        // head turned well away from the screen (reading from another screen / paper, or talking to someone beside them)
        if (f.turn > 0.6) {
          away += 1;
          if (away === 5) setToast({ text: "Please look at the screen.", tone: "warn" });
          if (away === 10 || (away > 10 && (away - 10) % 25 === 0)) report("looking_away", `head turned away for ${away} s`);
        } else away = Math.max(0, away - 2);
      } else if (n === 0) {
        crowd = 0;
        absent += 1;
        if (absent === 3) setToast({ text: "We can't see your face. Please stay in front of the camera.", tone: "warn" });
        if (absent === 6 || (absent > 6 && (absent - 6) % 20 === 0)) report("no_face", `no face in the camera for ${absent} s`, absent);
      } else {
        absent = 0;
        crowd += 1;
        if (crowd === 4 || (crowd > 4 && (crowd - 4) % 20 === 0)) report("no_face", `${n} faces in the camera`);
      }
    }, 1000);
    cleanups.push(() => clearInterval(faceIv));
    return () => cleanups.forEach((c) => c());
  }, [phase, report]);

  /* ---------- typing analytics ---------- */
  function onAnswerInput(e: React.FormEvent<HTMLTextAreaElement>) {
    const ne = e.nativeEvent as InputEvent;
    const next = e.currentTarget.value;
    const delta = next.length - answer.length;
    if (ne.inputType === "insertFromPaste" || ne.inputType === "insertFromDrop") pastedRef.current += Math.max(0, delta);
    else if (delta > RULES.largePasteChars && ne.inputType !== "insertText") {
      pastedRef.current += delta;
      report("large_paste", `${delta} characters inserted at once (${ne.inputType || "script"})`);
    } else if (delta > 0) typedRef.current += delta;
    setAnswer(next);
  }

  async function enterFullscreen() {
    try {
      await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      setNeedFullscreen(false);
    } catch {
      setToast({ text: "Your browser blocked full screen.", tone: "warn" });
    }
  }

  /* ---------- render ---------- */
  const opensAt = info ? new Date(info.opensAt).getTime() : 0;
  const closesAt = info ? new Date(info.closesAt).getTime() : 0;
  const tooEarly = now > 0 && now < opensAt;
  const tooLate = now > 0 && now > closesAt;

  return (
    <div data-candora className="min-h-screen">
      <canvas ref={canvasRef} hidden />
      {toast && (
        <div className={`animate-pop fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-xl px-5 py-3 text-sm font-semibold shadow-2xl ${toast.tone === "warn" ? "bg-amber-400 text-slate-900" : "bg-white text-slate-900"}`}>{toast.text}</div>
      )}

      {phase === "loading" && <Light><p className="text-slate-500">Loading interview…</p></Light>}

      {phase === "error" && (
        <Light>
          <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <p className="text-lg font-semibold text-slate-900">{error}</p>
            <Link href="/interview/schedule" className="mt-6 inline-block rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white">Schedule a new interview</Link>
          </div>
        </Light>
      )}

      {phase === "lobby" && info && (
        <Guidelines
          jobTitle={info.jobTitle}
          meta={`${info.candidateName} · ${new Date(info.scheduledAt).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}
          durationMin={info.durationMin}
          agreed={agreed}
          onAgree={setAgreed}
          canProceed={agreed && (!!joinToken || code.length === 6) && !tooEarly && !tooLate}
          onProceed={() => setPhase("setup")}
        >
          {!joinToken ? (
            <label className="block rounded-3xl border border-slate-200 bg-white p-6 text-sm font-semibold text-slate-700 shadow-sm">
              Access code
              <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" placeholder="••••••" className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 font-mono text-lg tracking-[0.3em] outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
            </label>
          ) : (
            <p className="rounded-3xl bg-emerald-50 px-6 py-4 text-sm text-emerald-800">Your joining link is verified. Please read the guidelines and give your consent to continue.</p>
          )}
          {tooEarly && <p className="mt-4 rounded-2xl bg-amber-50 px-5 py-3 text-sm text-amber-800">The room opens at {new Date(opensAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}, in {fmt(Math.ceil((opensAt - now) / 1000))}.</p>}
          {tooLate && <p className="mt-4 rounded-2xl bg-red-50 px-5 py-3 text-sm text-red-700">This slot has closed. Please schedule a new interview.</p>}
        </Guidelines>
      )}

      {phase === "setup" && info && <DeviceSetup voiceOnlyApproved={info.voiceOnlyApproved} requireScreenShare={!!info.requireScreenShare} rejoin={rejoin} error={setupError} onJoin={onJoin} />}

      {phase === "ready" && info && (startExpired ? (
        <Light>
          <h1 className="text-2xl font-bold">Start window expired</h1>
          <p className="mt-2 max-w-md text-sm text-slate-600">You did not press Start within 1 minute, so the page was closed and your camera was released. Open your joining link from the email again to continue (if your slot is still open).</p>
        </Light>
      ) : (
        <ReadyScreen
          round={info.round ?? "technical"}
          jobTitle={info.jobTitle}
          name={info.candidateName.split(" ")[0]}
          durationMin={info.durationMin}
          questionCount={info.questionCount}
          error={setupError}
          onStart={() => (readyRes.current ? startNow(readyRes.current) : Promise.resolve(false))}
          onExpire={expireReady}
        />
      ))}

      {phase === "interview" && !question && info && (
        <div className="room-bg grid min-h-screen place-items-center p-6 text-slate-900">
          <div className="animate-fade-up w-full max-w-md text-center">
            {avatarStream ? (
              <video autoPlay muted playsInline ref={(el) => { if (el && el.srcObject !== avatarStream) el.srcObject = avatarStream; }} className="mx-auto h-28 w-28 rounded-full object-cover shadow-lg ring-4 ring-white" />
            ) : facePic ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={facePic} alt="" className="mx-auto h-28 w-28 rounded-full object-cover shadow-lg ring-4 ring-white" />
            ) : (
              <div className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-indigo-500 text-4xl font-bold text-white shadow-lg">{INTERVIEWER.name.charAt(0)}</div>
            )}
            <p className="mt-3 text-sm font-bold">{INTERVIEWER.name} <span className="font-normal text-slate-500">· {INTERVIEWER.title}</span></p>
            <h1 className="mt-6 text-xl font-bold">Getting everything ready…</h1>
            <p className="mt-1 text-sm text-slate-500">We are checking your setup. {INTERVIEWER.name} will start the interview as soon as everything is OK.</p>
            <ul className="mx-auto mt-5 max-w-sm space-y-2 text-left text-sm">
              {[
                { label: "Camera", ok: !!streamRef.current?.getVideoTracks().some((t) => t.readyState === "live") || mode === "voice" },
                { label: "Microphone", ok: !!streamRef.current?.getAudioTracks().some((t) => t.readyState === "live") },
                { label: "Internet connection", ok: quality !== "offline" },
                ...(info.requireScreenShare ? [{ label: "Screen sharing", ok: shareOn === true }] : []),
                { label: `Connecting to ${INTERVIEWER.name}`, ok: avatarState !== "connecting" },
              ].map((c) => (
                <li key={c.label} className="flex items-center gap-3 room-glass rounded-xl px-4 py-2.5">
                  {c.ok ? (
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-500 text-[11px] font-bold text-white" aria-hidden>✓</span>
                  ) : (
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" aria-hidden />
                  )}
                  <span className={c.ok ? "text-slate-700" : "font-semibold text-slate-900"}>{c.label}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-slate-400">Please keep this tab open and stay in front of the camera.</p>
          </div>
        </div>
      )}

      {phase === "interview" && question && info && (
        <div className="animate-fade-up room-bg relative flex min-h-screen flex-col text-slate-900">
          <header className="flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 px-4 py-2.5 backdrop-blur sm:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-sm font-bold text-white shadow-sm">{(info.companyName || info.jobTitle).charAt(0).toUpperCase()}</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold leading-tight text-slate-900">{info.jobTitle}</p>
                <p className="truncate text-xs text-slate-500">{info.companyName ? `${info.companyName} · ` : ""}{info.round === "hr" ? "Round 2 · Discovery Call" : "Round 1 · Skill Showcase"}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              {recording && <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-600 ring-1 ring-red-200"><span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />REC</span>}
              <span className="hidden items-center gap-2 rounded-xl bg-slate-100 px-3 py-1.5 sm:flex" title="Time for this question">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Answer</span>
                <span className={`font-mono text-sm font-bold tabular-nums ${remaining <= 20 ? "text-red-600" : "text-slate-900"}`}>{fmt(remaining)}</span>
              </span>
              <span className="hidden items-center gap-2 rounded-xl bg-slate-100 px-3 py-1.5 sm:flex" title="Interview time left">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Left</span>
                <TimeLeft startedAt={info.startedAt} durationMin={info.durationMin} bare />
              </span>
              <ConnectionBadge quality={quality} rtt={rtt} />
            </div>
          </header>

          <main className="mx-auto flex w-full max-w-[1700px] flex-1 flex-col justify-center px-3 pb-28 pt-4 sm:px-6">
            <section className="flex min-w-0 flex-col gap-3">
              <InterviewerTile speaking={aiSpeaking} stream={avatarStream} volume={aiVolume} caption={showCaps ? aiCaption : ""} poster={facePic} headEl={headEl} label={`Question ${question.number} of ${question.total}`} />
              <div className="mx-auto flex items-center gap-1.5" aria-label={`Question ${question.number} of ${question.total}`}>
                {Array.from({ length: Math.max(question.total, 1) }, (_, i) => (
                  <span key={i} className={`h-1.5 rounded-full transition-all ${i + 1 < question.number ? "w-6 bg-emerald-500" : i + 1 === question.number ? "w-10 bg-indigo-500" : "w-6 bg-slate-300"}`} />
                ))}
              </div>
              <div className="mx-auto h-1 w-full max-w-md overflow-hidden rounded-full bg-slate-200">
                <div className={`h-full rounded-full transition-all duration-1000 ease-linear ${remaining <= 20 ? "bg-red-500" : "bg-indigo-400"}`} style={{ width: `${Math.min(100, (remaining / Math.max(limitRef.current, 1)) * 100)}%` }} />
              </div>
              <div className="mx-auto min-h-[2.5rem] w-full max-w-3xl text-center">
                {sttMissing && <p className="inline-block rounded-xl bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 ring-1 ring-amber-200">Voice answers need Google Chrome. Please open this interview in Chrome.</p>}
                {pendingSave && <p className="text-xs font-semibold text-amber-600">Answer will be saved when you reconnect…</p>}
              </div>
            </section>

            {/* your own camera: small self-view, bottom right, so the interviewer stays in the centre */}
            <div className="fixed bottom-24 right-5 z-20 w-44 overflow-hidden rounded-2xl bg-white p-1 shadow-xl ring-1 ring-slate-200 sm:w-60">
              <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-900">
                <video ref={attachVideo} autoPlay muted playsInline className={`h-full w-full scale-x-[-1] object-cover ${camOn && mode === "video" ? "" : "invisible"}`} />
                {(!camOn || mode === "voice") && (
                  <div className="absolute inset-0 grid place-items-center">
                    <span className="grid h-14 w-14 place-items-center rounded-full bg-blue-600 text-xl font-bold text-white">{info.candidateName.charAt(0)}</span>
                  </div>
                )}
                <span className="absolute bottom-2 left-2 rounded-md bg-black/55 px-2 py-0.5 text-xs font-medium text-white">You</span>
                {!micOn && <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-red-500 text-white"><MicOffIcon className="h-4 w-4" /></span>}
              </div>
            </div>
          </main>

          {soundBlocked && (
            <button onClick={() => resumeSound()} className="fixed left-1/2 top-24 z-30 -translate-x-1/2 rounded-full bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-xl ring-4 ring-white">🔊 Tap here to hear {INTERVIEWER.name}</button>
          )}

          {/* controls: a call bar like Meet / Zoom */}
          <div className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-[1fr_auto_1fr] items-center border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-8">
            <div className="hidden min-w-0 sm:block">
              <p className="truncate text-sm font-semibold text-slate-800">{info.jobTitle}</p>
              <p className="text-xs text-slate-500">{info.round === "hr" ? "Discovery Call" : "Skill Showcase"} · Question {question.number} of {question.total}</p>
            </div>
            <div className="col-start-2 flex items-center justify-center gap-3">
              <CallBtn title={micOn ? "Turn off microphone" : "Turn on microphone"} off={!micOn} onClick={toggleMic}>{micOn ? <MicIcon className="h-5 w-5" /> : <MicOffIcon className="h-5 w-5" />}</CallBtn>
              <CallBtn title={showCaps ? "Hide captions" : "Show captions"} onClick={() => setShowCaps((v) => !v)} on={showCaps}><CaptionsIcon className="h-5 w-5" /></CallBtn>
              <button onClick={() => setConfirmEnd(true)} title="End interview" className="grid h-12 w-16 place-items-center rounded-full bg-red-600 text-white shadow-sm transition hover:bg-red-500"><PhoneOffIcon className="h-5 w-5" /></button>
            </div>
            <div className="hidden items-center justify-end gap-2 sm:flex">
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><span className="h-2 w-2 rounded-full bg-emerald-500" />Interview in progress</span>
            </div>
          </div>

          {info.requireScreenShare && shareOn !== true && (
            <Overlay>
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">Screen sharing required</p>
              <p className="mt-2 text-lg font-bold">{shareOn === false ? "Screen sharing stopped" : "Share your screen to continue"}</p>
              <p className="mt-2 text-sm text-slate-600">This interview needs your screen to be shared with the interviewer. Your browser will ask you to choose what to share; nothing is shared without your permission.</p>
              <button onClick={shareScreen} className="mt-6 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white">Share screen</button>
            </Overlay>
          )}

          {banner && (
            <div role="alert" className="fixed inset-x-0 top-0 z-40 flex items-center justify-center gap-3 bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-900 shadow">
              <span>{banner.text}</span>
              <button onClick={() => setBanner(null)} className="rounded-md bg-black/10 px-2 py-0.5 text-xs">OK</button>
            </div>
          )}

          {warnNote && (
            <Overlay>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-600">Warning {warnNote.n} of {warnNote.max}</p>
              <p className="mt-2 text-lg font-bold">{warnNote.label}</p>
              <p className="mt-2 text-sm text-slate-600">
                {warnNote.n >= warnNote.max - 1
                  ? "This is your last warning. One more and the interview ends and you are disqualified."
                  : `This is recorded. After ${warnNote.max} warnings the interview ends and you are disqualified.`}
              </p>
              <button onClick={() => setWarnNote(null)} className="mt-6 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white">I understand</button>
            </Overlay>
          )}

          {showCriteria && (
            <Overlay>
              <p className="text-lg font-bold">How your answers are evaluated</p>
              <ul className="mt-3 space-y-1.5 text-left text-sm text-slate-600">
                <li><b>Relevance:</b> did you answer the question asked.</li>
                <li><b>Depth:</b> correct, specific, with real examples.</li>
                <li><b>Communication:</b> clear and well structured.</li>
                <li><b>Integrity:</b> your own words, camera on, no tab switching.</li>
              </ul>
              <button onClick={() => setShowCriteria(false)} className="mt-6 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white">Got it</button>
            </Overlay>
          )}

          {confirmEnd && (
            <Overlay>
              <p className="text-lg font-bold">End the interview?</p>
              <p className="mt-2 text-sm text-slate-600">You can&apos;t rejoin after ending. Unanswered questions will be marked as not answered.</p>
              <div className="mt-6 flex justify-center gap-3">
                <button onClick={() => setConfirmEnd(false)} className="rounded-lg bg-slate-100 px-5 py-2.5 text-sm font-semibold">Keep going</button>
                <button onClick={endInterview} className="rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white">End interview</button>
              </div>
            </Overlay>
          )}

          {reconnecting && (
            <Overlay>
              <span className="mx-auto block h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600" />
              <p className="mt-4 text-lg font-bold text-slate-900">Reconnecting…</p>
              <p className="mt-2 text-sm text-slate-600">Your connection dropped. Stay on this page — we&apos;ll continue automatically. The question timer keeps running on the server.</p>
            </Overlay>
          )}

        </div>
      )}

      {phase === "ended" && (
        <Feedback interviewId={id} token={tokenRef.current ?? ""} name={info ? info.candidateName.split(" ")[0] : "there"} fullName={info?.candidateName ?? ""} jobTitle={info?.jobTitle ?? ""} companyName={info?.companyName ?? null} resultWithin={info?.resultWithin ?? null} round={info?.round ?? "technical"} terminated={endInfo?.status === "terminated"} reason={endInfo?.reason} />
      )}
    </div>
  );
}

/** The interviewer for now: a soft orb that pulses and sends out rings while she speaks (the photo comes back with the talking avatar). */
function Orb({ speaking }: { speaking: boolean }) {
  return (
    <div className="relative grid h-56 w-56 place-items-center sm:h-64 sm:w-64">
      {speaking && (
        <>
          <span className="orb-ring" />
          <span className="orb-ring" style={{ animationDelay: "0.7s" }} />
          <span className="orb-ring" style={{ animationDelay: "1.4s" }} />
        </>
      )}
      <span className={`orb h-44 w-44 rounded-full sm:h-52 sm:w-52 ${speaking ? "orb-talk" : ""}`} />
    </div>
  );
}

function HrPhoto({ speaking }: { speaking: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <InterviewerScene speaking={speaking} />
    );
  return (
    <div className="flex h-full w-full justify-center overflow-hidden">
      <div className={`h-full origin-bottom ${speaking ? "interviewer-talk" : "interviewer-idle"}`} style={{ transform: "translateX(-7%)" }}>
        <div className="relative h-full" style={{ WebkitMaskImage: "linear-gradient(to right, transparent, #000 14%, #000 86%, transparent)", maskImage: "linear-gradient(to right, transparent, #000 14%, #000 86%, transparent)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/hr-interviewer.webp" alt="Interviewer" onError={() => setFailed(true)} className="h-full w-auto max-w-none" />
          {/* the mouth opens and closes while she speaks (placed on the lips of the photo) */}
          {speaking && <span aria-hidden className="interviewer-mouth" />}
        </div>
      </div>
    </div>
  );
}

function Light({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-screen place-items-center bg-slate-50 p-4 text-slate-900 sm:p-6">{children}</div>;
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#050b16]/85 p-6 backdrop-blur-sm">
      <div className="animate-pop max-w-md rounded-2xl bg-white p-8 text-center text-slate-900">{children}</div>
    </div>
  );
}

function CallBtn({ children, title, onClick, off, on, disabled }: { children: React.ReactNode; title: string; onClick: () => void; off?: boolean; on?: boolean; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} title={title} aria-label={title} className={`grid h-12 w-12 place-items-center rounded-full transition disabled:opacity-40 ${off ? "bg-red-100 text-red-600 hover:bg-red-200" : on ? "bg-indigo-100 text-indigo-700 hover:bg-indigo-200" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{children}</button>
  );
}

function Ctrl({ children, label, onClick, active, danger, disabled }: { children: React.ReactNode; label: string; onClick: () => void; active?: boolean; danger?: boolean; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} title={label} className="group flex flex-col items-center gap-1 disabled:opacity-40">
      <span className={`grid h-12 w-12 place-items-center rounded-full transition ${danger ? "bg-red-600 hover:bg-red-500" : active ? "bg-slate-100 hover:bg-slate-200" : "bg-red-100 hover:bg-red-200"}`}>{children}</span>
      <span className="text-[11px] text-slate-600">{label}</span>
    </button>
  );
}

function ConnectionBadge({ quality, rtt }: { quality: Quality; rtt: number | null }) {
  const level = { excellent: 4, good: 3, fair: 2, poor: 1, offline: 0 }[quality];
  const color = level >= 3 ? "bg-emerald-400" : level === 2 ? "bg-amber-400" : "bg-red-500";
  return (
    <span className="room-glass flex items-center gap-2 rounded-full px-3 py-1 text-slate-700" title={rtt !== null ? `${rtt} ms round trip` : "No connection"}>
      <span className="flex items-end gap-0.5">
        {[1, 2, 3, 4].map((i) => <span key={i} className={`w-1 rounded-sm ${i <= level ? color : "bg-slate-200"}`} style={{ height: 4 + i * 3 }} />)}
      </span>
      <span className="text-xs capitalize">{quality}{rtt !== null && quality !== "offline" ? ` · ${rtt}ms` : ""}</span>
    </span>
  );
}

function Select({ label, value, options, onChange, disabled }: { label: string; value: string; options: MediaDeviceInfo[]; onChange: (id: string) => void; disabled?: boolean }) {
  return (
    <label className="block text-xs font-semibold text-slate-500">
      {label}
      <select value={value} disabled={disabled || !options.length} onChange={(e) => onChange(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-slate-800 outline-none focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-400">
        {!value && <option value="">System default</option>}
        {options.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>)}
      </select>
    </label>
  );
}

function fmt(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Whole-interview countdown (length set by HR for this round). */
function TimeLeft({ startedAt, durationMin, bare }: { startedAt?: string | null; durationMin: number; bare?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const [mounted] = useState(() => Date.now());
  const start = startedAt ? new Date(startedAt).getTime() : mounted;
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.round((start + durationMin * 60_000 - now) / 1000));
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  if (bare) return <p className={`font-mono text-lg font-bold tabular-nums leading-tight ${left < 120 ? "text-red-600" : "text-slate-900"}`}>{mm}:{ss}</p>;
  return (
    <span className={`rounded-full px-3 py-1.5 font-mono text-xs font-semibold tabular-nums ${left < 120 ? "bg-red-50 text-red-600 ring-1 ring-red-200" : "bg-white text-slate-700 shadow-sm ring-1 ring-slate-200"}`} title="Interview time left">
      {mm}:{ss}
    </span>
  );
}
