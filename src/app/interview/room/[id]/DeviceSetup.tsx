"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AudioMeter,
  checkWebRTC,
  getCamera,
  getMic,
  listDevices,
  measureRtt,
  mediaErrorMessage,
  mediaSupported,
  permissionHelp,
  playTestSound,
  qualityFrom,
  queryPermission,
  recordSample,
  setSink,
  speakerSelectionSupported,
  watchPermission,
  type DeviceLists,
  type PermState,
  type Quality,
} from "@/lib/media";
import { countFaces } from "@/lib/faceCheck";
import { browserCheck, devtoolsLikelyOpen, frameBrightness, isVirtualCamera, scanForExtensions, screenIsExtended, type CheckResult } from "@/lib/proctor";
import { CamOffIcon, CheckDot, MicIcon, SpeakerIcon } from "./ui";

export type SetupResult = {
  stream: MediaStream;
  mode: "video" | "voice";
  cameraId?: string;
  micId?: string;
  speakerId?: string;
  checks: Record<string, CheckResult>;
  screen?: MediaStream; // the shared screen, when the interview requires it
};

type Props = {
  voiceOnlyApproved: boolean;
  requireScreenShare: boolean;
  rejoin: boolean;
  error: string | null;
  onJoin: (r: SetupResult) => Promise<boolean>; // true = joined, setup hands the stream over
};

const EMPTY: DeviceLists = { cameras: [], mics: [], speakers: [] };
const QUALITY_LABEL: Record<Quality, string> = { excellent: "Excellent", good: "Good", fair: "Fair", poor: "Poor", offline: "Offline" };

export function DeviceSetup({ voiceOnlyApproved, requireScreenShare, rejoin, error, onJoin }: Props) {
  const [mode, setMode] = useState<"video" | "voice">("video");
  const [devices, setDevices] = useState<DeviceLists>(EMPTY);
  const [camId, setCamId] = useState("");
  const [micId, setMicId] = useState("");
  const [spkId, setSpkId] = useState("");
  const [camOn, setCamOn] = useState(true);
  const [camPerm, setCamPerm] = useState<PermState>("unknown");
  const [micPerm, setMicPerm] = useState<PermState>("unknown");
  const [camErr, setCamErr] = useState<string | null>(null);
  const [micErr, setMicErr] = useState<string | null>(null);
  const [camStarting, setCamStarting] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [level, setLevel] = useState(0);
  const [micHeard, setMicHeard] = useState(false);
  const [micTest, setMicTest] = useState<{ state: "idle" | "recording" | "ready"; url?: string }>({ state: "idle" });
  const [spkState, setSpkState] = useState<"idle" | "playing" | "played" | "confirmed">("idle");
  const [volume, setVolume] = useState(0.8);
  const [lighting, setLighting] = useState<CheckResult | null>(null);
  const [online, setOnline] = useState(true);
  const [rtt, setRtt] = useState<number | null | undefined>(undefined);
  const [, setWebrtc] = useState<{ ok: boolean; detail: string } | null>(null);
  const [env, setEnv] = useState<Record<string, CheckResult>>({});
  const [joining, setJoining] = useState(false);
  const [localErr, setLocalErr] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  const videoTrack = useRef<MediaStreamTrack | null>(null);
  const audioTrack = useRef<MediaStreamTrack | null>(null);
  const videoEl = useRef<HTMLVideoElement | null>(null);
  const playbackEl = useRef<HTMLAudioElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const handedOff = useRef(false);
  const [screen, setScreen] = useState<MediaStream | null>(null);
  const [screenMsg, setScreenMsg] = useState<string | null>(null);
  const screenRef = useRef<MediaStream | null>(null);

  /** The browser's own picker opens; we only accept the entire screen (not a tab or a window). */
  async function shareScreen() {
    setScreenMsg(null);
    try {
      // Hints that make Chrome offer the whole screen first and hide this tab; the check below still rejects tabs and windows.
      const ds = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "monitor" }, monitorTypeSurfaces: "include", selfBrowserSurface: "exclude", surfaceSwitching: "exclude" } as unknown as DisplayMediaStreamOptions);
      const track = ds.getVideoTracks()[0];
      const surface = (track.getSettings() as { displaySurface?: string }).displaySurface;
      if (surface === "browser" || surface === "window") {
        ds.getTracks().forEach((t) => t.stop());
        setScreenMsg("Please share your entire screen, not just a tab or a window.");
        return;
      }
      track.addEventListener("ended", () => {
        if (screenRef.current === ds) {
          screenRef.current = null;
          setScreen(null);
          setScreenMsg("Screen sharing has been stopped. Please share your entire screen to proceed.");
        }
      });
      screenRef.current = ds;
      setScreen(ds);
    } catch {
      setScreenMsg("Screen sharing permission was denied. Please allow it to proceed.");
    }
  }
  const supported = mediaSupported();
  const sinkSupported = typeof window !== "undefined" && speakerSelectionSupported();

  const publish = useCallback(() => {
    const tracks = [videoTrack.current, audioTrack.current].filter((t): t is MediaStreamTrack => !!t && t.readyState === "live");
    setStream(tracks.length ? new MediaStream(tracks) : null);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!supported) return;
    const d = await listDevices();
    setDevices(d);
    return d;
  }, [supported]);

  /* ---------- start / switch devices ---------- */
  const startCamera = useCallback(
    async (deviceId?: string) => {
      setCamStarting(true);
      setCamErr(null);
      try {
        const t = await getCamera(deviceId || undefined);
        videoTrack.current?.stop();
        videoTrack.current = t;
        t.onended = () => {
          setCamErr("Your camera was disconnected. Reconnect it or pick another camera.");
          publish();
        };
        setCamId(t.getSettings().deviceId ?? deviceId ?? "");
        setCamOn(true);
        setCamPerm("granted");
        publish();
        refreshDevices();
      } catch (e) {
        const m = mediaErrorMessage(e, "camera");
        setCamErr(m.message);
        if (m.code === "denied") setCamPerm("denied");
      } finally {
        setCamStarting(false);
      }
    },
    [publish, refreshDevices],
  );

  const startMic = useCallback(
    async (deviceId?: string) => {
      setMicErr(null);
      try {
        const t = await getMic(deviceId || undefined);
        audioTrack.current?.stop();
        audioTrack.current = t;
        t.onended = () => {
          setMicErr("Your microphone was disconnected. Reconnect it or pick another one.");
          publish();
        };
        setMicId(t.getSettings().deviceId ?? deviceId ?? "");
        setMicPerm("granted");
        setMicHeard(false);
        publish();
        refreshDevices();
      } catch (e) {
        const m = mediaErrorMessage(e, "microphone");
        setMicErr(m.message);
        if (m.code === "denied") setMicPerm("denied");
      }
    },
    [publish, refreshDevices],
  );

  function cameraOff() {
    videoTrack.current?.stop();
    videoTrack.current = null;
    setCamOn(false);
    setLighting(null);
    publish();
  }

  /* ---------- mount: permissions, devices, environment ---------- */
  useEffect(() => {
    if (!supported) return;
    queryPermission("camera").then(setCamPerm);
    queryPermission("microphone").then(setMicPerm);
    const un1 = watchPermission("camera", (s) => {
      setCamPerm(s);
      if (s === "granted" && !videoTrack.current) startCamera();
    });
    const un2 = watchPermission("microphone", (s) => {
      setMicPerm(s);
      if (s === "granted" && !audioTrack.current) startMic();
    });
    // Ask for both in one prompt first, then hand tracks to the right slots.
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: { echoCancellation: true, noiseSuppression: true } });
        s.getTracks().forEach((t) => t.stop());
      } catch {
        /* individual starts below report the precise error */
      }
      await startCamera();
      await startMic();
    })();
    const onChange = async () => {
      const d = await refreshDevices();
      if (!d) return;
      if (videoTrack.current?.readyState === "ended" && d.cameras[0]) startCamera(d.cameras[0].deviceId);
      if (audioTrack.current?.readyState === "ended" && d.mics[0]) startMic(d.mics[0].deviceId);
    };
    navigator.mediaDevices.addEventListener("devicechange", onChange);
    return () => {
      un1();
      un2();
      navigator.mediaDevices.removeEventListener("devicechange", onChange);
      if (!handedOff.current) {
        screenRef.current?.getTracks().forEach((t) => t.stop());
        videoTrack.current?.stop();
        audioTrack.current?.stop();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runEnvChecks = useCallback(async () => {
    const ext = await screenIsExtended();
    const found = scanForExtensions();
    setEnv({
      browser: browserCheck(),
      singleScreen: ext === true ? { ok: false, detail: "Disconnect the second monitor." } : { ok: true, detail: ext === null ? "Use one screen" : "One screen" },
      // Extensions no longer block the interview (a common extension was failing every candidate's check).
      extensions: { ok: true, detail: found.length ? "Extension detected — allowed" : "None detected" },
      devtools: devtoolsLikelyOpen() ? { ok: false, detail: "Close developer tools (F12)." } : { ok: true, detail: "Closed" },
    });
  }, []);

  const runConnection = useCallback(async () => {
    setOnline(navigator.onLine);
    setRtt(undefined);
    setWebrtc(null);
    setRtt(await measureRtt());
    setWebrtc(await checkWebRTC());
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      runEnvChecks();
      runConnection();
    }, 0);
    const on = () => {
      setOnline(true);
      runConnection();
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [runEnvChecks, runConnection]);

  /* ---------- preview + meters ---------- */
  useEffect(() => {
    const v = videoEl.current;
    if (!v) return;
    v.srcObject = stream && stream.getVideoTracks().length ? new MediaStream(stream.getVideoTracks()) : null;
    v.play().catch(() => {});
  }, [stream]);

  useEffect(() => {
    const t = audioTrack.current;
    if (!t || t.readyState !== "live") return;
    const meter = new AudioMeter(t);
    let raf = 0;
    let lastSet = 0;
    const tick = (ts: number) => {
      const l = meter.level();
      if (l > 0.18) setMicHeard(true);
      if (ts - lastSet > 50) {
        setLevel(l);
        lastSet = ts;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      meter.close();
    };
  }, [stream]);

  useEffect(() => {
    if (!camOn || !stream?.getVideoTracks().length) return;
    const check = async () => {
      const v = videoEl.current;
      if (!v || !canvas.current) return;
      const b = frameBrightness(v, canvas.current);
      if (b === null) return;
      if (b < 25) return setLighting({ ok: false, detail: "Too dark — turn on a light or uncover the camera." });
      const n = await countFaces(v);
      if (n === 0) return setLighting({ ok: false, detail: "No face detected — sit centred in front of the camera." });
      if (n !== null && n > 1) return setLighting({ ok: false, detail: `${n} faces detected — only you may be in frame.` });
      if (n === 1) return setLighting({ ok: true, detail: "Face clearly visible" });
      setLighting({ ok: true, detail: b > 200 ? "Very bright — avoid a window behind you" : "Good lighting" });
    };
    const t = setInterval(check, 1500);
    const first = setTimeout(check, 600);
    return () => {
      clearInterval(t);
      clearTimeout(first);
    };
  }, [stream, camOn]);

  /* ---------- tests ---------- */
  async function testMic() {
    if (!audioTrack.current) return;
    setMicTest({ state: "recording" });
    try {
      const url = await recordSample(audioTrack.current, 3000);
      setMicTest({ state: "ready", url });
      setTimeout(async () => {
        if (!playbackEl.current) return;
        playbackEl.current.src = url;
        await setSink(playbackEl.current, spkId).catch(() => {});
        playbackEl.current.play().catch(() => {});
      }, 50);
    } catch {
      setMicTest({ state: "idle" });
      setLocalErr("Recording isn't supported in this browser — the live level meter is enough.");
    }
  }

  async function testSpeaker() {
    setSpkState("playing");
    try {
      if ("speechSynthesis" in window) {
        // a real sentence, so the candidate hears a human voice (not just a beep)
        await new Promise<void>((done) => {
          const u = new SpeechSynthesisUtterance("Hello! This is a speaker test. If you can hear my voice clearly, please press Yes.");
          u.volume = volume;
          u.rate = 0.95;
          u.onend = () => done();
          u.onerror = () => done();
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(u);
        });
      } else {
        await playTestSound(spkId || undefined, volume);
      }
      setSpkState("played");
    } catch {
      setSpkState("idle");
      setLocalErr("Couldn't play the test sound. Check your output device and volume.");
    }
  }

  /* ---------- readiness ---------- */
  const camTrack = stream?.getVideoTracks()[0];
  const camLabel = camTrack?.label ?? "";
  const hasCam = !!camTrack;
  const hasMic = !!stream?.getAudioTracks().length;
  const camera: CheckResult = !camOn
    ? { ok: false, detail: "Camera is off" }
    : camErr
      ? { ok: false, detail: camErr }
      : !stream?.getVideoTracks().length
        ? { ok: false, detail: camStarting ? "Starting…" : "Not started" }
        : isVirtualCamera(camLabel)
          ? { ok: false, detail: `Virtual camera not allowed (${camLabel})` }
          : { ok: true, detail: camLabel || "Working" };
  const microphone: CheckResult = micErr
    ? { ok: false, detail: micErr }
    : !stream?.getAudioTracks().length
      ? { ok: false, detail: "Not started" }
      : micHeard
        ? { ok: true, detail: "Voice detected" }
        : { ok: false, detail: "Say a few words so we can hear you" };
  const network: CheckResult = !online ? { ok: false, detail: "You are offline" } : rtt === undefined ? { ok: false, detail: "Testing…" } : rtt === null ? { ok: false, detail: "Can't reach the interview server" } : { ok: true, detail: `${QUALITY_LABEL[qualityFrom(rtt)]} · ${rtt} ms` };

  const checks: Record<string, CheckResult> = {
    camera,
    lighting: lighting ?? { ok: false, detail: "Waiting for camera" },
    microphone,
    network,
    ...(requireScreenShare ? { screen: screen ? { ok: true, detail: "Entire screen shared" } : { ok: false, detail: screenMsg ?? "Share your entire screen" } } : {}),
    ...env,
  };
  const baseRequired = mode === "voice" ? ["microphone", "network", "browser", "singleScreen", "extensions", "devtools"] : ["camera", "lighting", "microphone", "network", "browser", "singleScreen", "extensions", "devtools"];
  const required = requireScreenShare ? [...baseRequired, "screen"] : baseRequired;
  const failing = required.filter((k) => !checks[k]?.ok);
  const ready = failing.length === 0;

  async function join() {
    setLocalErr(null);
    await runEnvChecks();
    // Full screen is no longer forced: the interview runs in the normal browser window.
    const tracks = [mode === "video" ? videoTrack.current : null, audioTrack.current].filter((t): t is MediaStreamTrack => !!t);
    if (mode === "voice") cameraOff();
    setJoining(true);
    handedOff.current = true;
    const ok = await onJoin({
      stream: new MediaStream(tracks),
      mode,
      cameraId: camId,
      micId,
      speakerId: spkId,
      screen: screen ?? undefined,
      checks: { ...checks, fullscreen: { ok: true, detail: "Not required" }, speaker: { ok: spkState === "confirmed" || spkState === "played", detail: spkState } },
    });
    if (!ok) {
      handedOff.current = false;
      setJoining(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
  }

  const help = permissionHelp();
  const blocked = camPerm === "denied" || micPerm === "denied";

  if (!supported) {
    return (
      <Shell>
        <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <p className="text-lg font-semibold text-slate-900">This browser can&apos;t use a camera or microphone</p>
          <p className="mt-2 text-sm text-slate-600">Open this link in the latest Google Chrome or Microsoft Edge on a laptop or desktop.</p>
        </div>
      </Shell>
    );
  }

  const labels: Record<string, string> = { network: "Internet", browser: "Supported browser", singleScreen: "Single monitor", extensions: "Browser extensions", devtools: "Developer tools" };
  const problems = failing.filter((k) => labels[k]);
  const camShown = camOn && !!stream?.getVideoTracks().length;

  return (
    <Shell>
      <canvas ref={canvas} hidden />
      <audio ref={playbackEl} hidden />
      <div className="mx-auto max-w-2xl">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{rejoin ? "Rejoin your interview" : "Check your setup"}</h1>
          <p className="mt-1.5 text-sm text-slate-500">Camera, microphone, speakers{requireScreenShare ? " and screen" : ""}. Nothing is recorded until the interview starts.</p>
        </div>

        {voiceOnlyApproved && (
          <div className="mx-auto mt-5 grid max-w-sm grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            {(["video", "voice"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${mode === m ? "bg-white text-brand-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
                {m === "video" ? "Video interview" : "Voice only (approved)"}
              </button>
            ))}
          </div>
        )}

        {/* camera */}
        <div className="relative mx-auto mt-6 aspect-video max-w-xl overflow-hidden rounded-2xl bg-slate-900 shadow-sm">
          <video ref={videoEl} muted playsInline className={`h-full w-full scale-x-[-1] object-cover transition-opacity duration-300 ${camShown ? "opacity-100" : "opacity-0"}`} />
          {!camShown && (
            <div className="absolute inset-0 grid place-items-center px-6 text-center text-slate-300">
              <div>
                <CamOffIcon className="mx-auto h-9 w-9" />
                <p className="mt-2 text-sm">{camStarting ? "Starting camera…" : camErr ?? (mode === "voice" ? "Voice-only interview, camera not needed" : "Camera is off")}</p>
              </div>
            </div>
          )}
          {camOn && lighting && <span className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-xs font-semibold ${lighting.ok ? "bg-emerald-500/90 text-white" : "bg-amber-400 text-slate-900"}`}>{lighting.detail}</span>}
        </div>

        {/* the checks, one simple list */}
        <div className="mt-5 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-3 p-4">
            <CheckDot state={camera.ok ? "ok" : camStarting ? "pending" : mode === "voice" ? "warn" : "fail"} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">Camera</p>
              <p className="truncate text-xs text-slate-500">{camera.detail}</p>
            </div>
            <div className="w-full sm:w-56">
              <DeviceSelect label="" icon={null} value={camId} options={devices.cameras} disabled={mode === "voice"} onChange={(id) => { setCamId(id); startCamera(id); }} />
            </div>
            <button onClick={() => (camOn && hasCam ? cameraOff() : startCamera(camId))} className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200">{camOn && hasCam ? "Turn off" : "Turn on"}</button>
          </div>

          <div className="p-4">
            <div className="flex flex-wrap items-center gap-3">
              <CheckDot state={microphone.ok ? "ok" : micErr ? "fail" : "pending"} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">Microphone</p>
                <p className="text-xs text-slate-500">{micHeard ? "We can hear you" : "Say this out loud: “Hello, I am ready for my interview.”"}</p>
              </div>
              <div className="w-full sm:w-56">
                <DeviceSelect label="" icon={null} value={micId} options={devices.mics} onChange={(id) => { setMicId(id); startMic(id); }} />
              </div>
            </div>
            <div className="mt-3 flex items-end gap-0.5 rounded-lg bg-slate-50 px-3 py-2">
              <MicIcon className="mr-2 h-4 w-4 self-center text-slate-500" />
              {Array.from({ length: 24 }).map((_, i) => (
                <span key={i} className={`w-1.5 rounded-full transition-all duration-75 ${level * 24 > i ? "bg-emerald-500" : "bg-slate-200"}`} style={{ height: `${6 + (i % 6) * 2.4}px` }} />
              ))}
              <button onClick={testMic} disabled={!hasMic || micTest.state === "recording"} className="ml-auto self-center rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 disabled:opacity-50">
                {micTest.state === "recording" ? "Recording 3s…" : micTest.state === "ready" ? "Record again" : "Record & play back"}
              </button>
            </div>
          </div>

          <div className="p-4">
            <div className="flex flex-wrap items-center gap-3">
              <CheckDot state={spkState === "confirmed" ? "ok" : "pending"} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">Speakers</p>
                <p className="text-xs text-slate-500">{spkState === "confirmed" ? "Speakers working" : "We will speak a sentence. Check that you can hear it."}</p>
              </div>
              <div className="w-full sm:w-56">
                <DeviceSelect label="" icon={null} value={spkId} options={devices.speakers} disabled={!sinkSupported} placeholder={sinkSupported ? "System default" : "System default"} onChange={(id) => { setSpkId(id); setSpkState("idle"); }} />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 px-3 py-2">
              <button onClick={testSpeaker} disabled={spkState === "playing"} className="inline-flex items-center gap-2 rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm ring-1 ring-slate-200 disabled:opacity-50">
                <SpeakerIcon className="h-4 w-4" /> {spkState === "playing" ? "Speaking…" : "Play a sentence"}
              </button>
              <label className="flex items-center gap-2 text-xs text-slate-500">
                Volume
                <input type="range" min={0.1} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="w-24 accent-brand-600" />
              </label>
              {spkState === "played" && (
                <span className="ml-auto flex items-center gap-2 text-xs text-slate-600">
                  Did you hear it?
                  <button onClick={() => setSpkState("confirmed")} className="rounded-md bg-brand-600 px-2.5 py-1 font-semibold text-white">Yes</button>
                  <button onClick={() => setShowHelp(true)} className="rounded-md bg-white px-2.5 py-1 font-semibold text-slate-700 ring-1 ring-slate-200">No</button>
                </span>
              )}
            </div>
          </div>

          {requireScreenShare && (
            <div className="p-4">
              <div className="flex flex-wrap items-center gap-3">
                <CheckDot state={screen ? "ok" : screenMsg ? "fail" : "pending"} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">Screen</p>
                  <p className={`text-xs ${screenMsg && !screen ? "text-red-600" : "text-slate-500"}`}>{screen ? "Entire screen is shared" : screenMsg ?? "Choose “Entire screen” and press Share. Tabs and windows are not accepted."}</p>
                </div>
                <button type="button" onClick={shareScreen} className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700">{screen ? "Share again" : "Share entire screen"}</button>
              </div>
            </div>
          )}
        </div>

        {(blocked || showHelp) && (
          <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-slate-700">
            <p className="font-semibold text-blue-900">{showHelp && !blocked ? "No sound?" : `Allow access in ${help.browser}`}</p>
            {showHelp && !blocked ? (
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>Turn up your system volume and unmute.</li>
                <li>Pick your headphones or speakers in the Speaker list.</li>
                <li>On Windows, check Settings → System → Sound → Output.</li>
              </ul>
            ) : (
              <ol className="mt-2 list-decimal space-y-1 pl-5">{help.steps.map((st) => <li key={st}>{st}</li>)}</ol>
            )}
            <button onClick={() => { setShowHelp(false); startCamera(camId); startMic(micId); }} className="mt-3 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white">Retry</button>
          </div>
        )}

        {problems.length > 0 && (
          <ul className="mt-4 space-y-1.5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
            {problems.map((k) => (
              <li key={k}><b>{labels[k]}:</b> {checks[k]?.detail}</li>
            ))}
          </ul>
        )}

        {(error || localErr) && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error ?? localErr}</p>}

        {/* join, at the bottom */}
        <div className="mt-6">
          <button onClick={join} disabled={!ready || joining} className="w-full rounded-xl bg-brand-600 py-4 text-base font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-300">
            {joining ? "Joining…" : ready ? (rejoin ? "Rejoin interview" : "Join interview") : `Complete ${failing.length} check${failing.length > 1 ? "s" : ""} to join`}
          </button>
          {!ready && (
            <p className="mt-2 text-center text-xs text-slate-500">
              Still needed: {failing.map((k) => ({ camera: "camera", lighting: "face in view", microphone: "say a sentence", screen: "share entire screen", ...labels }[k] ?? k)).join(", ")}
            </p>
          )}
        </div>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="animate-fade-up min-h-screen bg-gradient-to-b from-white via-[#f8f6ff] to-[#efeaff] px-4 py-10 text-slate-900 sm:px-6 sm:py-14">{children}</div>;
}

function DeviceSelect({ label, icon, value, options, onChange, disabled, placeholder }: { label: string; icon: React.ReactNode; value: string; options: MediaDeviceInfo[]; onChange: (id: string) => void; disabled?: boolean; placeholder?: string }) {
  return (
    <label className="text-xs font-semibold text-slate-500">
      {label ? <span className="flex items-center gap-1.5">{icon} {label}</span> : null}
      <select
        value={value}
        disabled={disabled || !options.length}
        onChange={(e) => onChange(e.target.value)}
        className={`${label ? "mt-1.5 " : ""}w-full truncate rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100 disabled:bg-slate-50 disabled:text-slate-400`}
      >
        {!options.length || !value ? <option value="">{placeholder ?? "No device found"}</option> : null}
        {options.map((d, i) => (
          <option key={d.deviceId} value={d.deviceId}>{d.label || `${label || "Device"} ${i + 1}`}</option>
        ))}
      </select>
    </label>
  );
}
