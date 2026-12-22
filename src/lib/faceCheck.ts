// Face detection for the interview room, running in the browser (MediaPipe BlazeFace, ~230 KB model, no data leaves the page).
// Chrome's built-in FaceDetector is experimental and missing on most computers, so the room cannot rely on it.
// The wasm files are in /public/mediapipe and the model in /public/models.

type Det = { keypoints?: { x: number; y: number }[] };
type Detector = { detectForVideo: (v: HTMLVideoElement, t: number) => { detections: Det[] } };

let loading: Promise<Detector | null> | null = null;

export function loadFaceDetector(): Promise<Detector | null> {
  loading ??= (async () => {
    try {
      // The model runtime prints an "INFO:" line through console.error, which the Next dev overlay shows as an error. Drop only that.
      const log = console.error;
      console.error = (...a: unknown[]) => {
        if (typeof a[0] === "string" && a[0].startsWith("INFO:")) return;
        log.apply(console, a);
      };
      const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
      return (await FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "/models/blaze_face_short_range.tflite", delegate: "CPU" },
        runningMode: "VIDEO",
        minDetectionConfidence: 0.55,
      })) as unknown as Detector;
    } catch (e) {
      console.warn("[face] detector could not load", e);
      return null;
    }
  })();
  return loading;
}

/**
 * Faces in the current frame, and for a single face how far the head is turned (0 = facing the screen, 1 = fully sideways),
 * worked out from the nose position between the eyes. null when the detector is not ready.
 */
export async function readFaces(video: HTMLVideoElement): Promise<{ n: number; turn: number } | null> {
  const d = await loadFaceDetector();
  if (!d || video.readyState < 2 || !video.videoWidth) return null;
  try {
    const found = d.detectForVideo(video, performance.now()).detections;
    let turn = 0;
    const k = found.length === 1 ? found[0].keypoints : undefined;
    if (k && k.length >= 3) {
      const eyeGap = Math.abs(k[0].x - k[1].x) || 1;
      const mid = (k[0].x + k[1].x) / 2;
      turn = Math.min(1, Math.abs(k[2].x - mid) / eyeGap);
    }
    return { n: found.length, turn };
  } catch {
    return null;
  }
}

export async function countFaces(video: HTMLVideoElement): Promise<number | null> {
  return (await readFaces(video))?.n ?? null;
}
