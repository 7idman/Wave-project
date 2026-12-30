import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ObservatoryIcons } from "./ObservatoryIcons";

export type LivenessChallengeId = "center" | "turn_left" | "turn_right" | "nod" | "hold";

export interface LivenessChallengeResult {
  id: LivenessChallengeId;
  label: string;
  passedAt: string;
}

export interface LivenessMetadata {
  method: "live_gesture_v1" | "manual_camera_fallback";
  challenges: LivenessChallengeResult[];
  startedAt: string;
  completedAt: string;
  durationMs: number;
  lightingAvg: number;
  faceDetectorUsed: boolean;
}

export interface LiveGestureCompletion {
  selfieDataUrl: string;
  proofSheetDataUrl: string;
  metadata: LivenessMetadata;
}

export interface LiveGestureLivenessProps {
  onComplete: (result: LiveGestureCompletion) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}

interface ChallengeSpec {
  id: LivenessChallengeId;
  title: string;
  hint: string;
  arrow: string;
}

interface FaceBox {
  x: number; // center x in mirrored analysis canvas space [0..ANALYSIS_W]
  y: number; // center y in mirrored analysis canvas space [0..ANALYSIS_H]
  w: number;
  h: number;
}

interface FaceLandmarksMetrics {
  noseRatioX: number; // (nose.x - eyeMidX) / eyeDist (negative = user turned screen-left)
  noseRatioY: number; // (nose.y - eyeMidY) / eyeDist (higher = looking/nodding down)
}

interface CachedFaceDetectorResult {
  box: FaceBox;
  landmarks: FaceLandmarksMetrics | null;
  at: number;
}

interface NeutralBaseline {
  x: number;
  y: number;
  w: number;
  h: number;
  horizAsym: number;
  vertAsym: number;
  luma: number;
  noseRatioX: number | null;
  noseRatioY: number | null;
  tplValues: Float32Array;
  tplNorm: number;
  tplHalfW: number;
  tplHalfH: number;
  tplStep: number;
}

interface NativeLandmark {
  type?: string;
  locations?: Array<{ x: number; y: number }>;
}

interface NativeDetectedFace {
  boundingBox?: { x: number; y: number; width: number; height: number };
  landmarks?: NativeLandmark[];
}

interface NativeFaceDetector {
  detect: (source: HTMLCanvasElement) => Promise<NativeDetectedFace[]>;
}

const CHALLENGE_MAP: Record<LivenessChallengeId, ChallengeSpec> = {
  center: {
    id: "center",
    title: "Center your face",
    hint: "Keep your face inside the oval with even light.",
    arrow: "●",
  },
  turn_left: {
    id: "turn_left",
    title: "Turn left",
    hint: "Slowly turn your head left, toward the arrow.",
    arrow: "←",
  },
  turn_right: {
    id: "turn_right",
    title: "Turn right",
    hint: "Slowly turn your head right, toward the arrow.",
    arrow: "→",
  },
  nod: {
    id: "nod",
    title: "Nod gently",
    hint: "Tilt your chin down slightly, then look back up.",
    arrow: "↕",
  },
  hold: {
    id: "hold",
    title: "Look straight & hold",
    hint: "Face the camera directly and stay still.",
    arrow: "◉",
  },
};

const ANALYSIS_W = 160;
const ANALYSIS_H = 120;
// Matches SVG overlay viewBox="0 0 320 240" oval cx=160 cy=120 rx=76 ry=96
const OVAL_CX = ANALYSIS_W * 0.5; // 80
const OVAL_CY = ANALYSIS_H * 0.5; // 60
const OVAL_RX = ANALYSIS_W * (76 / 320); // 38
const OVAL_RY = ANALYSIS_H * (96 / 240); // 48
const OVAL_W = OVAL_RX * 2; // 76
const OVAL_H = OVAL_RY * 2; // 96

const EMA_ALPHA = 0.45;
const FRAME_INTERVAL_MS = 100;
const MANUAL_UNLOCK_MS = 12000;
const WRONG_DIR_GRACE_MS = 600;
const FD_STALE_MS = 700;

const ACCENT_HEX = "#22C55E";
const WARN_HEX = "#F59E0B";

// Exact ellipse starting strictly at 12 o'clock (160, 24) sweeping clockwise
const OVAL_PROGRESS_PATH = "M 160 24 A 76 96 0 0 1 160 216 A 76 96 0 0 1 160 24";

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function buildChallengeSequence(): ChallengeSpec[] {
  const sequences: LivenessChallengeId[][] = [
    ["center", "turn_left", "turn_right", "hold"],
    ["center", "turn_right", "turn_left", "hold"],
    ["center", "turn_left", "nod", "hold"],
    ["center", "turn_right", "nod", "hold"],
  ];
  const pick = sequences[Math.floor(Math.random() * sequences.length)];
  return pick.map((id) => CHALLENGE_MAP[id]);
}

function captureFrameDataUrl(video: HTMLVideoElement, maxW = 960, quality = 0.88): string {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const scale = Math.min(1, maxW / Math.max(vw, vh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(vw * scale));
  canvas.height = Math.max(1, Math.round(vh * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  // Un-mirrored canonical frame so compliance review matches natural face orientation against gov ID
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

function drawCoverMirrored(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  dw: number,
  dh: number
): void {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const targetRatio = dw / dh;
  const videoRatio = vw / vh;
  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;
  if (videoRatio > targetRatio) {
    sw = vh * targetRatio;
    sx = (vw - sw) / 2;
  } else if (videoRatio < targetRatio) {
    sh = vw / targetRatio;
    sy = (vh - sh) / 2;
  }
  ctx.save();
  ctx.translate(dw, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
  ctx.restore();
}

function extractLandmarkMetrics(landmarks?: NativeLandmark[]): FaceLandmarksMetrics | null {
  if (!Array.isArray(landmarks) || landmarks.length === 0) return null;
  let leftEye: { x: number; y: number } | null = null;
  let rightEye: { x: number; y: number } | null = null;
  let nose: { x: number; y: number } | null = null;
  for (const lm of landmarks) {
    const loc = lm?.locations?.[0];
    if (!loc || !Number.isFinite(loc.x) || !Number.isFinite(loc.y)) continue;
    if (lm.type === "eye") {
      if (!leftEye) leftEye = loc;
      else if (!rightEye) rightEye = loc;
    } else if (lm.type === "nose") {
      nose = loc;
    }
  }
  if (!leftEye || !rightEye || !nose) return null;
  const eyeDist = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);
  if (eyeDist < 6) return null;
  const eyeMidX = (leftEye.x + rightEye.x) / 2;
  const eyeMidY = (leftEye.y + rightEye.y) / 2;
  return {
    noseRatioX: (nose.x - eyeMidX) / eyeDist,
    noseRatioY: (nose.y - eyeMidY) / eyeDist,
  };
}

function isStrictSkin(yVal: number, cb: number, cr: number): boolean {
  return yVal > 45 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
}

function isAdaptiveSkin(yVal: number, cb: number, cr: number): boolean {
  const isGlare = yVal > 236 && Math.abs(cb - 128) < 9 && Math.abs(cr - 128) < 9;
  return !isGlare && yVal > 34 && cb >= 72 && cb <= 132 && cr >= 127 && cr <= 180 && cr - cb >= 9;
}

function buildBaselineTemplate(
  gray: Uint8Array,
  face: FaceBox
): { tplValues: Float32Array; tplNorm: number; tplHalfW: number; tplHalfH: number; tplStep: number } {
  const tplStep = 2;
  const tplHalfW = Math.round(clamp(face.w * 0.34, 14, 24));
  const tplHalfH = Math.round(clamp(face.h * 0.3, 12, 22));
  const cx = Math.round(clamp(face.x, tplHalfW + 2, ANALYSIS_W - tplHalfW - 3));
  const cy = Math.round(clamp(face.y, tplHalfH + 2, ANALYSIS_H - tplHalfH - 3));

  const samples: number[] = [];
  let sum = 0;
  for (let dy = -tplHalfH; dy <= tplHalfH; dy += tplStep) {
    const row = (cy + dy) * ANALYSIS_W;
    for (let dx = -tplHalfW; dx <= tplHalfW; dx += tplStep) {
      const v = gray[row + cx + dx];
      samples.push(v);
      sum += v;
    }
  }
  const n = samples.length || 1;
  const mean = sum / n;
  const tplValues = new Float32Array(samples.length);
  let normSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const z = samples[i] - mean;
    tplValues[i] = z;
    normSq += z * z;
  }
  return {
    tplValues,
    tplNorm: Math.sqrt(normSq),
    tplHalfW,
    tplHalfH,
    tplStep,
  };
}

function matchBaselineTemplate(
  gray: Uint8Array,
  baseline: NeutralBaseline
): { dx: number; dy: number; ncc: number } {
  const { tplValues, tplNorm, tplHalfW, tplHalfH, tplStep } = baseline;
  if (tplNorm < 20 || tplValues.length === 0) {
    return { dx: 0, dy: 0, ncc: 0 };
  }

  const baseCx = Math.round(baseline.x);
  const baseCy = Math.round(baseline.y);
  const cols = Math.floor((2 * tplHalfW) / tplStep) + 1;
  const rows = Math.floor((2 * tplHalfH) / tplStep) + 1;
  const count = rows * cols;

  const evalOffset = (ox: number, oy: number, stride: number): number => {
    const cx = baseCx + ox;
    const cy = baseCy + oy;
    if (
      cx - tplHalfW < 1 ||
      cx + tplHalfW >= ANALYSIS_W - 1 ||
      cy - tplHalfH < 1 ||
      cy + tplHalfH >= ANALYSIS_H - 1
    ) {
      return -1;
    }
    let pSum = 0;
    let pSq = 0;
    let dot = 0;
    let k = 0;
    for (let r = 0; r < rows; r += stride) {
      const y = cy - tplHalfH + r * tplStep;
      const rowOff = y * ANALYSIS_W;
      const tRow = r * cols;
      for (let c = 0; c < cols; c += stride) {
        const x = cx - tplHalfW + c * tplStep;
        const p = gray[rowOff + x];
        const t = tplValues[tRow + c];
        pSum += p;
        pSq += p * p;
        dot += p * t;
        k++;
      }
    }
    if (k < 12) return -1;
    const pVar = pSq - (pSum * pSum) / k;
    if (pVar < 40) return -1;
    // Because tpl is zero-mean on the full grid, compute exact zero-mean dot for stride=1 or scaled for stride=2
    if (stride === 1) {
      return dot / (tplNorm * Math.sqrt(pVar));
    }
    let tSum = 0;
    let tSq = 0;
    for (let r = 0; r < rows; r += stride) {
      const tRow = r * cols;
      for (let c = 0; c < cols; c += stride) {
        const tv = tplValues[tRow + c];
        tSum += tv;
        tSq += tv * tv;
      }
    }
    const tVar = tSq - (tSum * tSum) / k;
    if (tVar < 20) return -1;
    const cov = dot - (pSum * tSum) / k;
    return cov / Math.sqrt(tVar * pVar);
  };

  // Coarse sweep (step 3px horizontally/vertically, stride 2 on patch)
  let bestOx = 0;
  let bestOy = 0;
  let bestScore = -1;
  const maxOx = 24;
  const maxOy = 18;
  for (let oy = -maxOy; oy <= maxOy; oy += 3) {
    for (let ox = -maxOx; ox <= maxOx; ox += 3) {
      const score = evalOffset(ox, oy, 2);
      if (score > bestScore) {
        bestScore = score;
        bestOx = ox;
        bestOy = oy;
      }
    }
  }

  // Fine refinement (+/- 2px at full 1px shift resolution)
  let fineOx = bestOx;
  let fineOy = bestOy;
  let fineScore = -1;
  for (let oy = bestOy - 2; oy <= bestOy + 2; oy++) {
    for (let ox = bestOx - 2; ox <= bestOx + 2; ox++) {
      if (Math.abs(ox) > maxOx || Math.abs(oy) > maxOy) continue;
      const score = evalOffset(ox, oy, 1);
      if (score > fineScore) {
        fineScore = score;
        fineOx = ox;
        fineOy = oy;
      }
    }
  }

  if (!Number.isFinite(fineScore) || count === 0) {
    return { dx: 0, dy: 0, ncc: 0 };
  }
  return { dx: fineOx, dy: fineOy, ncc: fineScore };
}

function buildProofContactSheet(
  frames: Array<{ label: string; dataUrl: string; passedAt: string }>
): Promise<string> {
  return new Promise((resolve) => {
    const valid = frames.filter((f) => Boolean(f.dataUrl));
    if (!valid.length) {
      resolve("");
      return;
    }
    const cols = valid.length;
    const cellW = 280;
    const cellH = 210;
    const headerH = 38;
    const footerH = 42;
    const canvas = document.createElement("canvas");
    canvas.width = cols * cellW;
    canvas.height = headerH + cellH + footerH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      resolve(valid[valid.length - 1].dataUrl);
      return;
    }
    ctx.fillStyle = "#09090b";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = ACCENT_HEX;
    ctx.font = "600 13px Poppins, Urbanist, sans-serif";
    ctx.fillText("WAVE LIVE SELFIE CHECK", 14, 24);
    ctx.fillStyle = "#a1a1aa";
    ctx.font = "11px Poppins, Urbanist, sans-serif";
    const rightText = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
    ctx.fillText(rightText, Math.max(260, canvas.width - 175), 24);

    let loaded = 0;
    const finalize = () => {
      try {
        resolve(canvas.toDataURL("image/jpeg", 0.84));
      } catch {
        resolve(valid[valid.length - 1].dataUrl);
      }
    };

    valid.forEach((frame, idx) => {
      const img = new Image();
      img.onload = () => {
        const x = idx * cellW;
        const ratio = Math.max(cellW / (img.width || 1), cellH / (img.height || 1));
        const sw = cellW / ratio;
        const sh = cellH / ratio;
        const sx = ((img.width || cellW) - sw) / 2;
        const sy = ((img.height || cellH) - sh) / 2;
        ctx.drawImage(img, sx, sy, sw, sh, x, headerH, cellW, cellH);

        ctx.strokeStyle = "rgba(34, 197, 94, 0.45)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, headerH + 1, cellW - 2, cellH - 2);

        ctx.fillStyle = "#ffffff";
        ctx.font = "600 12px Poppins, Urbanist, sans-serif";
        ctx.fillText(`${idx + 1}. ${frame.label}`, x + 10, headerH + cellH + 18);
        ctx.fillStyle = ACCENT_HEX;
        ctx.font = "11px Poppins, Urbanist, sans-serif";
        ctx.fillText(`PASSED ${frame.passedAt.slice(11, 19)} UTC`, x + 10, headerH + cellH + 34);

        loaded += 1;
        if (loaded === valid.length) finalize();
      };
      img.onerror = () => {
        loaded += 1;
        if (loaded === valid.length) finalize();
      };
      img.src = frame.dataUrl;
    });
  });
}

export const LiveGestureLiveness: React.FC<LiveGestureLivenessProps> = ({
  onComplete,
  onCancel,
  onError,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevGrayRef = useRef<Uint8Array | null>(null);
  const skinMaskRef = useRef<Uint8Array>(new Uint8Array(ANALYSIS_W * ANALYSIS_H));
  const grayBufRef = useRef<Uint8Array>(new Uint8Array(ANALYSIS_W * ANALYSIS_H));
  const gradBufRef = useRef<Uint8Array>(new Uint8Array(ANALYSIS_W * ANALYSIS_H));
  const rafTimerRef = useRef<number | null>(null);

  const faceDetectorRef = useRef<NativeFaceDetector | null>(null);
  const faceDetectorUsedRef = useRef(false);
  const fdHasHitRef = useRef(false);
  const lastFdRef = useRef<CachedFaceDetectorResult | null>(null);

  const smoothFaceRef = useRef<FaceBox | null>(null);
  const missedFaceFramesRef = useRef(0);
  const baselineRef = useRef<NeutralBaseline | null>(null);
  const smoothTplDxRef = useRef(0);
  const smoothTplDyRef = useRef(0);
  const sustainedFramesRef = useRef(0);
  const nodPhaseRef = useRef<"await_down" | "await_up">("await_down");
  const nodDownFramesRef = useRef(0);
  const nodPeakSnapshotRef = useRef("");
  const stepMotionPeakRef = useRef(0);

  const startedAtRef = useRef<string>(new Date().toISOString());
  const stepStartedAtRef = useRef<number>(Date.now());
  const progressRef = useRef<number>(0);
  const lightingSamplesRef = useRef<number[]>([]);
  const capturedFramesRef = useRef<Array<{ label: string; dataUrl: string; passedAt: string }>>([]);
  const completedResultsRef = useRef<LivenessChallengeResult[]>([]);
  const stepIdxRef = useRef<number>(0);
  const finishingRef = useRef<boolean>(false);
  const lastFeedbackRef = useRef<string>("Starting front camera…");
  const lastLightingRef = useRef<string>("");
  const lastProgressIntRef = useRef<number>(0);

  const [challenges, setChallenges] = useState<ChallengeSpec[]>(() => buildChallengeSequence());
  const [stepIndex, setStepIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [feedback, setFeedback] = useState("Starting front camera…");
  const [lightingWarn, setLightingWarn] = useState("");
  const [wrongDirWarn, setWrongDirWarn] = useState(false);
  const [allowManual, setAllowManual] = useState(false);
  const [previewStrip, setPreviewStrip] = useState<Array<{ label: string; dataUrl: string }>>([]);
  const [processingProof, setProcessingProof] = useState(false);

  const currentChallenge = challenges[stepIndex] || challenges[challenges.length - 1];
  const challengesRef = useRef(challenges);
  challengesRef.current = challenges;

  const setFeedbackSafe = useCallback((msg: string) => {
    if (lastFeedbackRef.current !== msg) {
      lastFeedbackRef.current = msg;
      setFeedback(msg);
    }
  }, []);

  const setLightingSafe = useCallback((msg: string) => {
    if (lastLightingRef.current !== msg) {
      lastLightingRef.current = msg;
      setLightingWarn(msg);
    }
  }, []);

  const setProgressSafe = useCallback((val: number) => {
    const rounded = Math.round(clamp(val, 0, 100));
    if (lastProgressIntRef.current !== rounded) {
      lastProgressIntRef.current = rounded;
      setProgress(rounded);
    }
  }, []);

  const stopStream = useCallback(() => {
    if (rafTimerRef.current !== null) {
      window.clearInterval(rafTimerRef.current);
      rafTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const finalizeVerification = useCallback(
    async (method: "live_gesture_v1" | "manual_camera_fallback") => {
      if (finishingRef.current) return;
      finishingRef.current = true;
      setProcessingProof(true);
      const video = videoRef.current;
      const selfieDataUrl = video ? captureFrameDataUrl(video, 1100, 0.9) : "";
      if (!selfieDataUrl) {
        finishingRef.current = false;
        setProcessingProof(false);
        onError("Could not capture camera photo. Please try again or upload a selfie.");
        return;
      }

      const completedAt = new Date().toISOString();
      const durationMs = Math.max(0, Date.now() - Date.parse(startedAtRef.current));
      const samples = lightingSamplesRef.current;
      const lightingAvg = samples.length
        ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
        : 0;

      const sheetFrames = capturedFramesRef.current.slice(0, 3);
      if (sheetFrames.length < 3) {
        sheetFrames.push({ label: "Final Selfie", dataUrl: selfieDataUrl, passedAt: completedAt });
      }
      const proofSheetDataUrl = await buildProofContactSheet(sheetFrames);

      stopStream();
      onComplete({
        selfieDataUrl,
        proofSheetDataUrl,
        metadata: {
          method,
          challenges: [...completedResultsRef.current],
          startedAt: startedAtRef.current,
          completedAt,
          durationMs,
          lightingAvg,
          faceDetectorUsed: faceDetectorUsedRef.current,
        },
      });
    },
    [onComplete, onError, stopStream]
  );

  const advanceStep = useCallback(
    (spec: ChallengeSpec) => {
      const video = videoRef.current;
      const nowIso = new Date().toISOString();
      const snapshot =
        spec.id === "nod" && nodPeakSnapshotRef.current
          ? nodPeakSnapshotRef.current
          : video
            ? captureFrameDataUrl(video, 560, 0.8)
            : "";

      completedResultsRef.current = [
        ...completedResultsRef.current,
        { id: spec.id, label: spec.title, passedAt: nowIso },
      ];
      if (snapshot && spec.id !== "hold") {
        capturedFramesRef.current = [
          ...capturedFramesRef.current,
          { label: spec.title, dataUrl: snapshot, passedAt: nowIso },
        ];
        setPreviewStrip((prev) => [...prev, { label: spec.title, dataUrl: snapshot }]);
      }

      const nextIdx = stepIdxRef.current + 1;
      if (nextIdx >= challengesRef.current.length) {
        setProgressSafe(100);
        setWrongDirWarn(false);
        setFeedbackSafe("All checks complete - saving your selfie…");
        void finalizeVerification("live_gesture_v1");
        return;
      }

      stepIdxRef.current = nextIdx;
      setStepIndex(nextIdx);
      progressRef.current = 0;
      setProgressSafe(0);
      setWrongDirWarn(false);
      prevGrayRef.current = null;
      sustainedFramesRef.current = 0;
      nodPhaseRef.current = "await_down";
      nodDownFramesRef.current = 0;
      nodPeakSnapshotRef.current = "";
      stepMotionPeakRef.current = 0;
      smoothTplDxRef.current = 0;
      smoothTplDyRef.current = 0;
      stepStartedAtRef.current = Date.now();
      setAllowManual(false);
      setFeedbackSafe(challengesRef.current[nextIdx].hint);
    },
    [finalizeVerification, setFeedbackSafe, setProgressSafe]
  );

  useEffect(() => {
    let cancelled = false;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onError("Live camera is unavailable in this browser. Use Upload File instead.");
      return;
    }

    const FaceDetectorCtor = (window as unknown as { FaceDetector?: new (opts: object) => NativeFaceDetector })
      .FaceDetector;
    if (typeof FaceDetectorCtor === "function") {
      try {
        faceDetectorRef.current = new FaceDetectorCtor({ fastMode: true, maxDetectedFaces: 1 });
      } catch {
        faceDetectorRef.current = null;
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = ANALYSIS_W;
    canvas.height = ANALYSIS_H;
    analysisCanvasRef.current = canvas;

    const boot = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        startedAtRef.current = new Date().toISOString();
        stepStartedAtRef.current = Date.now();
        setCameraReady(true);
        setFeedbackSafe(challengesRef.current[0].hint);
      } catch (err: unknown) {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : "";
          onError(message || "Camera permission denied. Upload a clear selfie instead.");
        }
      }
    };

    void boot();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [onError, setFeedbackSafe, stopStream]);

  // Real-time offline face localization, YCbCr skin clustering, baseline NCC tracking & gesture verification
  useEffect(() => {
    if (!cameraReady || processingProof) return;
    let detectorBusy = false;
    let disposed = false;

    const interval = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = analysisCanvasRef.current;
      if (!video || !canvas || video.readyState < 2 || finishingRef.current) return;

      const now = Date.now();
      const stepElapsed = now - stepStartedAtRef.current;
      if (stepElapsed > MANUAL_UNLOCK_MS) {
        setAllowManual(true);
      }

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      // Mirror & center-crop to match CSS object-fit: cover + scaleX(-1) exactly
      drawCoverMirrored(ctx, video, ANALYSIS_W, ANALYSIS_H);
      const imgData = ctx.getImageData(0, 0, ANALYSIS_W, ANALYSIS_H).data;

      const gray = grayBufRef.current;
      const grad = gradBufRef.current;
      const skinMask = skinMaskRef.current;
      skinMask.fill(0);

      // 1) Grayscale conversion + oval lighting statistics + dual-pass YCbCr skin masks
      let roiSum = 0;
      let roiSq = 0;
      let ovalCount = 0;
      let strictOvalHits = 0;
      let adaptiveOvalHits = 0;

      const expRx = OVAL_RX * 1.42;
      const expRy = OVAL_RY * 1.24;
      const maxSkinY = OVAL_CY + OVAL_RY * 1.05;
      const minSkinY = OVAL_CY - OVAL_RY * 1.18;

      for (let y = 0; y < ANALYSIS_H; y++) {
        const dyOval = (y - OVAL_CY) / OVAL_RY;
        const dyExp = (y - OVAL_CY) / expRy;
        const dyOvalSq = dyOval * dyOval;
        const dyExpSq = dyExp * dyExp;
        const inVertBand = y >= minSkinY && y <= maxSkinY;

        for (let x = 0; x < ANALYSIS_W; x++) {
          const i = y * ANALYSIS_W + x;
          const p = i * 4;
          const r = imgData[p];
          const g = imgData[p + 1];
          const b = imgData[p + 2];

          const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
          gray[i] = Math.round(yVal);

          const dxOval = (x - OVAL_CX) / OVAL_RX;
          const inOval = dxOval * dxOval + dyOvalSq <= 1;
          if (inOval) {
            roiSum += yVal;
            roiSq += yVal * yVal;
            ovalCount++;
          }

          if (inVertBand) {
            const dxExp = (x - OVAL_CX) / expRx;
            if (dxExp * dxExp + dyExpSq <= 1) {
              const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
              const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
              if (isStrictSkin(yVal, cb, cr)) {
                skinMask[i] = 2; // strict skin
                if (inOval) strictOvalHits++;
              } else if (isAdaptiveSkin(yVal, cb, cr)) {
                skinMask[i] = 1; // warm/cool adaptive skin fallback
                if (inOval) adaptiveOvalHits++;
              }
            }
          }
        }
      }

      const mean = ovalCount ? roiSum / ovalCount : 0;
      const variance = ovalCount ? Math.max(0, roiSq / ovalCount - mean * mean) : 0;
      const stdDev = Math.sqrt(variance);
      lightingSamplesRef.current.push(mean);
      if (lightingSamplesRef.current.length > 60) lightingSamplesRef.current.shift();

      // Precompute fast Sobel-lite gradient magnitude across frame interior
      for (let y = 1; y < ANALYSIS_H - 1; y++) {
        const row = y * ANALYSIS_W;
        for (let x = 1; x < ANALYSIS_W - 1; x++) {
          const i = row + x;
          const gx = Math.abs(gray[i + 1] - gray[i - 1]);
          const gy = Math.abs(gray[i + ANALYSIS_W] - gray[i - ANALYSIS_W]);
          const mag = gx + gy;
          grad[i] = mag > 255 ? 255 : mag;
        }
      }

      // Copy current frame for next-tick diff before any early exit
      const prev = prevGrayRef.current;
      prevGrayRef.current = new Uint8Array(gray);

      if (mean < 30) {
        setLightingSafe("It's a bit dark - face a light source or brighten your screen.");
        setWrongDirWarn(false);
        return;
      }
      if (mean > 238) {
        setLightingSafe("Too much glare - move away from bright backlight.");
        setWrongDirWarn(false);
        return;
      }
      if (stdDev < 11) {
        setLightingSafe("Camera looks covered or blank - position your face in the oval.");
        setWrongDirWarn(false);
        return;
      }
      setLightingSafe("");

      // 2) Native FaceDetector (async, non-blocking, mirrored coordinate space)
      if (faceDetectorRef.current && !detectorBusy) {
        detectorBusy = true;
        faceDetectorRef.current
          .detect(canvas)
          .then((faces) => {
            if (disposed) return;
            faceDetectorUsedRef.current = true;
            const face = Array.isArray(faces) ? faces[0] : null;
            const bb = face?.boundingBox;
            if (bb && bb.width >= 16 && bb.height >= 16) {
              fdHasHitRef.current = true;
              lastFdRef.current = {
                box: {
                  x: bb.x + bb.width / 2,
                  y: bb.y + bb.height / 2,
                  w: bb.width,
                  h: bb.height,
                },
                landmarks: extractLandmarkMetrics(face?.landmarks),
                at: Date.now(),
              };
            }
          })
          .catch(() => {
            faceDetectorRef.current = null;
          })
          .finally(() => {
            detectorBusy = false;
          });
      }

      const fdFresh =
        lastFdRef.current && now - lastFdRef.current.at <= FD_STALE_MS ? lastFdRef.current : null;

      // 3) YCbCr skin-tone cluster centroid + outlier-clipped bounding box + edge verification
      const strictOvalCov = ovalCount ? strictOvalHits / ovalCount : 0;
      const adaptiveOvalCov = ovalCount ? (strictOvalHits + adaptiveOvalHits) / ovalCount : 0;
      const useAdaptive = strictOvalCov < 0.08;
      const minMaskVal = useAdaptive ? 1 : 2;
      const ovalCoverage = useAdaptive ? adaptiveOvalCov : strictOvalCov;

      let rawSumX = 0;
      let rawSumY = 0;
      let rawSumXX = 0;
      let rawSumYY = 0;
      let rawCount = 0;

      for (let y = 2; y < ANALYSIS_H - 2; y++) {
        const row = y * ANALYSIS_W;
        for (let x = 2; x < ANALYSIS_W - 2; x++) {
          if (skinMask[row + x] >= minMaskVal) {
            rawSumX += x;
            rawSumY += y;
            rawSumXX += x * x;
            rawSumYY += y * y;
            rawCount++;
          }
        }
      }

      let skinBox: FaceBox | null = null;
      let skinMeanGrad = 0;
      if (rawCount >= Math.max(40, ovalCount * 0.08) && ovalCoverage >= 0.08) {
        const rmx = rawSumX / rawCount;
        const rmy = rawSumY / rawCount;
        const rstdX = Math.sqrt(Math.max(1, rawSumXX / rawCount - rmx * rmx));
        const rstdY = Math.sqrt(Math.max(1, rawSumYY / rawCount - rmy * rmy));
        const limX = Math.max(18, 2.0 * rstdX);
        const limY = Math.max(22, 2.0 * rstdY);

        let sumX = 0;
        let sumY = 0;
        let sumXX = 0;
        let sumYY = 0;
        let count = 0;
        let minX = ANALYSIS_W;
        let maxX = 0;
        let minY = ANALYSIS_H;
        let maxY = 0;
        let gradSum = 0;

        for (let y = 2; y < ANALYSIS_H - 2; y++) {
          if (Math.abs(y - rmy) > limY) continue;
          const row = y * ANALYSIS_W;
          for (let x = 2; x < ANALYSIS_W - 2; x++) {
            if (Math.abs(x - rmx) > limX) continue;
            const i = row + x;
            if (skinMask[i] >= minMaskVal) {
              sumX += x;
              sumY += y;
              sumXX += x * x;
              sumYY += y * y;
              gradSum += grad[i];
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
              count++;
            }
          }
        }

        if (count >= Math.max(36, ovalCount * 0.08)) {
          const cxSkin = sumX / count;
          const cySkin = sumY / count;
          const stdX = Math.sqrt(Math.max(1, sumXX / count - cxSkin * cxSkin));
          const stdY = Math.sqrt(Math.max(1, sumYY / count - cySkin * cySkin));
          const faceW = Math.min(maxX - minX, stdX * 3.6);
          const faceH = Math.min(maxY - minY, stdY * 3.6);
          skinMeanGrad = gradSum / count;

          // Reject smooth flat beige/tan walls: real faces contain eye/brow/nose/mouth edges
          if (skinMeanGrad >= 7.0 && faceW >= 14 && faceH >= 18) {
            skinBox = { x: cxSkin, y: cySkin, w: faceW, h: faceH };
          }
        }
      }

      const spec = challengesRef.current[stepIdxRef.current];
      if (!spec) return;

      // Choose authoritative face box: native FaceDetector when fresh, else verified YCbCr skin cluster
      const activeRawBox: FaceBox | null = fdFresh
        ? fdFresh.box
        : spec.id === "center" || spec.id === "hold"
          ? fdHasHitRef.current
            ? null
            : skinBox
          : skinBox;

      const facePresent = activeRawBox !== null;

      if (activeRawBox) {
        missedFaceFramesRef.current = 0;
        const prevSmooth = smoothFaceRef.current;
        if (!prevSmooth) {
          smoothFaceRef.current = { ...activeRawBox };
        } else {
          smoothFaceRef.current = {
            x: EMA_ALPHA * activeRawBox.x + (1 - EMA_ALPHA) * prevSmooth.x,
            y: EMA_ALPHA * activeRawBox.y + (1 - EMA_ALPHA) * prevSmooth.y,
            w: EMA_ALPHA * activeRawBox.w + (1 - EMA_ALPHA) * prevSmooth.w,
            h: EMA_ALPHA * activeRawBox.h + (1 - EMA_ALPHA) * prevSmooth.h,
          };
        }
      } else {
        missedFaceFramesRef.current++;
        if (missedFaceFramesRef.current > 6) {
          smoothFaceRef.current = null;
        }
      }

      const smoothFace = smoothFaceRef.current;
      const baseline = baselineRef.current;

      // 4) Horizontal & vertical texture/edge + skin asymmetry anchored at neutral midline
      const anchorX = baseline ? baseline.x : OVAL_CX;
      const anchorY = baseline ? baseline.y : OVAL_CY;
      const anchorRx = baseline ? Math.max(18, baseline.w * 0.56) : OVAL_RX;
      const anchorRy = baseline ? Math.max(22, baseline.h * 0.56) : OVAL_RY;

      let leftGrad = 0;
      let rightGrad = 0;
      let leftSkin = 0;
      let rightSkin = 0;
      let leftCount = 0;
      let rightCount = 0;
      let topGrad = 0;
      let botGrad = 0;
      let topCount = 0;
      let botCount = 0;

      const ayStart = Math.max(2, Math.floor(anchorY - anchorRy));
      const ayEnd = Math.min(ANALYSIS_H - 3, Math.ceil(anchorY + anchorRy));
      const axStart = Math.max(2, Math.floor(anchorX - anchorRx * 1.25));
      const axEnd = Math.min(ANALYSIS_W - 3, Math.ceil(anchorX + anchorRx * 1.25));

      for (let y = ayStart; y <= ayEnd; y++) {
        const ny = (y - anchorY) / anchorRy;
        const nySq = ny * ny;
        const row = y * ANALYSIS_W;
        for (let x = axStart; x <= axEnd; x++) {
          const nx = (x - anchorX) / (anchorRx * 1.15);
          if (nx * nx + nySq > 1) continue;
          const i = row + x;
          const gVal = grad[i];
          const isSk = skinMask[i] >= minMaskVal ? 1 : 0;

          if (x < anchorX - 2) {
            leftGrad += gVal;
            leftSkin += isSk;
            leftCount++;
          } else if (x > anchorX + 2) {
            rightGrad += gVal;
            rightSkin += isSk;
            rightCount++;
          }
          if (y < anchorY - 2) {
            topGrad += gVal;
            topCount++;
          } else if (y > anchorY + 2) {
            botGrad += gVal;
            botCount++;
          }
        }
      }

      const leftGradMean = leftCount ? leftGrad / leftCount : 0;
      const rightGradMean = rightCount ? rightGrad / rightCount : 0;
      const leftSkinFrac = leftCount ? leftSkin / leftCount : 0;
      const rightSkinFrac = rightCount ? rightSkin / rightCount : 0;
      const topGradMean = topCount ? topGrad / topCount : 0;
      const botGradMean = botCount ? botGrad / botCount : 0;

      const horizGradAsym = (rightGradMean - leftGradMean) / Math.max(1, rightGradMean + leftGradMean);
      const horizSkinAsym = (rightSkinFrac - leftSkinFrac) / Math.max(0.05, rightSkinFrac + leftSkinFrac);
      const horizAsym = 0.6 * horizGradAsym + 0.4 * horizSkinAsym;
      const vertAsym = (botGradMean - topGradMean) / Math.max(1, botGradMean + topGradMean);

      // 5) Global-luminance-compensated motion strictly inside the face box
      let boxMotion = 0;
      if (prev) {
        const refBox = smoothFace || { x: OVAL_CX, y: OVAL_CY, w: OVAL_W * 0.72, h: OVAL_H * 0.72 };
        const mx0 = Math.max(2, Math.floor(refBox.x - refBox.w * 0.58));
        const mx1 = Math.min(ANALYSIS_W - 3, Math.ceil(refBox.x + refBox.w * 0.58));
        const my0 = Math.max(2, Math.floor(refBox.y - refBox.h * 0.58));
        const my1 = Math.min(ANALYSIS_H - 3, Math.ceil(refBox.y + refBox.h * 0.58));

        let signedSum = 0;
        let boxCount = 0;
        for (let y = my0; y <= my1; y++) {
          const row = y * ANALYSIS_W;
          for (let x = mx0; x <= mx1; x++) {
            const i = row + x;
            signedSum += gray[i] - prev[i];
            boxCount++;
          }
        }
        const globalShift = boxCount ? signedSum / boxCount : 0;
        let absSum = 0;
        for (let y = my0; y <= my1; y++) {
          const row = y * ANALYSIS_W;
          for (let x = mx0; x <= mx1; x++) {
            const i = row + x;
            const d = Math.abs(gray[i] - prev[i] - globalShift);
            if (d >= 3) absSum += d;
          }
        }
        boxMotion = boxCount ? absSum / boxCount : 0;
        if (boxMotion > stepMotionPeakRef.current) {
          stepMotionPeakRef.current = boxMotion;
        }
      }

      // Need at least one previous frame for motion estimation
      if (!prev) return;

      // 6) Baseline-relative facial feature patch matching (lighting/skin-tone invariant)
      let templateValid = false;
      let tplDx = 0;
      let tplDy = 0;
      if (baseline) {
        const match = matchBaselineTemplate(gray, baseline);
        if (match.ncc >= 0.36) {
          templateValid = true;
          smoothTplDxRef.current = 0.55 * match.dx + 0.45 * smoothTplDxRef.current;
          smoothTplDyRef.current = 0.55 * match.dy + 0.45 * smoothTplDyRef.current;
          tplDx = smoothTplDxRef.current;
          tplDy = smoothTplDyRef.current;
        }
      }

      // 7) Step evaluation
      if (spec.id === "center") {
        setWrongDirWarn(false);
        if (!facePresent || !smoothFace) {
          progressRef.current = Math.max(0, progressRef.current - 6);
          setFeedbackSafe("Center your face inside the oval");
        } else {
          const offX = smoothFace.x - OVAL_CX;
          const offY = smoothFace.y - OVAL_CY;
          const sizeRatio = smoothFace.w / OVAL_W;
          const centeredX = Math.abs(offX) <= OVAL_W * 0.14;
          const centeredY = Math.abs(offY) <= OVAL_H * 0.14;
          const sizeOk = sizeRatio >= 0.28 && sizeRatio <= 0.85;

          if (!sizeOk) {
            progressRef.current = Math.max(0, progressRef.current - 5);
            setFeedbackSafe(
              sizeRatio < 0.28
                ? "Move a little closer to the camera"
                : "Move back slightly so your face fits the oval"
            );
          } else if (!centeredX || !centeredY) {
            progressRef.current = Math.max(0, progressRef.current - 5);
            if (!centeredX) {
              setFeedbackSafe(offX < 0 ? "Move slightly right to center" : "Move slightly left to center");
            } else {
              setFeedbackSafe(offY < 0 ? "Lower your camera or tilt down slightly" : "Lift your head slightly to center");
            }
          } else if (boxMotion >= 5.5) {
            progressRef.current = Math.max(0, progressRef.current - 4);
            setFeedbackSafe("Hold still for a moment…");
          } else {
            progressRef.current = Math.min(100, progressRef.current + 10);
            setFeedbackSafe("Good hold - keep still");
          }
        }

        setProgressSafe(progressRef.current);
        if (progressRef.current >= 100 && smoothFace) {
          const tpl = buildBaselineTemplate(gray, smoothFace);
          baselineRef.current = {
            x: smoothFace.x,
            y: smoothFace.y,
            w: smoothFace.w,
            h: smoothFace.h,
            horizAsym,
            vertAsym,
            luma: mean,
            noseRatioX: fdFresh?.landmarks?.noseRatioX ?? null,
            noseRatioY: fdFresh?.landmarks?.noseRatioY ?? null,
            ...tpl,
          };
          advanceStep(spec);
        }
        return;
      }

      if (!baseline) {
        // Safety fallback if restarted mid-step
        setFeedbackSafe("Center your face inside the oval");
        return;
      }

      const centroidDx = smoothFace ? smoothFace.x - baseline.x : 0;
      const centroidDy = smoothFace ? smoothFace.y - baseline.y : 0;
      const asymDelta = horizAsym - baseline.horizAsym;
      const vertAsymDelta = vertAsym - baseline.vertAsym;

      const noseDeltaX =
        fdFresh?.landmarks && baseline.noseRatioX !== null
          ? fdFresh.landmarks.noseRatioX - baseline.noseRatioX
          : null;
      const noseDeltaY =
        fdFresh?.landmarks && baseline.noseRatioY !== null
          ? fdFresh.landmarks.noseRatioY - baseline.noseRatioY
          : null;

      // Guard against occlusion/wave spikes where template vanishes & bounding box collapses
      const likelyOcclusion =
        !templateValid &&
        boxMotion > 18 &&
        smoothFace !== null &&
        smoothFace.w < baseline.w * 0.62;

      const effDx = templateValid && facePresent
        ? 0.65 * tplDx + 0.35 * centroidDx
        : templateValid
          ? tplDx
          : centroidDx;
      const effDy = templateValid && facePresent
        ? 0.65 * tplDy + 0.35 * centroidDy
        : templateValid
          ? tplDy
          : centroidDy;

      const hasLiveStepMotion = stepMotionPeakRef.current >= 1.15;
      const graceOver = stepElapsed > WRONG_DIR_GRACE_MS;

      if (spec.id === "turn_left") {
        const leftThresholdX = 0.055 * ANALYSIS_W; // 8.8px
        const wrongRight =
          (templateValid && tplDx >= 0.04 * ANALYSIS_W) ||
          (facePresent && centroidDx >= 0.045 * ANALYSIS_W) ||
          (noseDeltaX !== null && noseDeltaX >= 0.12);
        const verticalDom = Math.abs(effDy) > Math.max(8, Math.abs(effDx) * 1.15);

        const leftByCentroid = facePresent && centroidDx <= -leftThresholdX;
        const leftByTemplate = templateValid && tplDx <= -0.05 * ANALYSIS_W;
        const leftByNose = noseDeltaX !== null && noseDeltaX <= -0.14;
        const leftByAsym =
          asymDelta <= -0.06 &&
          ((facePresent && centroidDx <= -0.025 * ANALYSIS_W) ||
            (templateValid && tplDx <= -0.025 * ANALYSIS_W));

        if (wrongRight) {
          sustainedFramesRef.current = 0;
          progressRef.current = Math.max(0, progressRef.current - (graceOver ? 14 : 6));
          setWrongDirWarn(graceOver);
          setFeedbackSafe(
            graceOver
              ? "Turn slightly left - you moved right"
              : "Now turn your head left, past center"
          );
        } else if (verticalDom) {
          sustainedFramesRef.current = 0;
          progressRef.current = Math.max(0, progressRef.current - 8);
          setWrongDirWarn(false);
          setFeedbackSafe("Turn side-to-side to the left, not up or down");
        } else if (
          !likelyOcclusion &&
          hasLiveStepMotion &&
          (leftByCentroid || leftByTemplate || leftByNose || leftByAsym)
        ) {
          sustainedFramesRef.current++;
          setWrongDirWarn(false);
          const cap = sustainedFramesRef.current >= 4 ? 100 : 84;
          progressRef.current = Math.min(cap, progressRef.current + 20);
          setFeedbackSafe("Good left turn - hold briefly");
        } else if (effDx <= -0.025 * ANALYSIS_W && !likelyOcclusion && hasLiveStepMotion) {
          sustainedFramesRef.current = Math.max(0, sustainedFramesRef.current - 1);
          progressRef.current = Math.min(24, Math.max(0, progressRef.current - 1));
          setWrongDirWarn(false);
          setFeedbackSafe("Keep turning slightly further left");
        } else {
          sustainedFramesRef.current = 0;
          progressRef.current = Math.max(0, progressRef.current - 5);
          setWrongDirWarn(false);
          setFeedbackSafe(spec.hint);
        }
      } else if (spec.id === "turn_right") {
        const rightThresholdX = 0.055 * ANALYSIS_W; // 8.8px
        const wrongLeft =
          (templateValid && tplDx <= -0.04 * ANALYSIS_W) ||
          (facePresent && centroidDx <= -0.045 * ANALYSIS_W) ||
          (noseDeltaX !== null && noseDeltaX <= -0.12);
        const verticalDom = Math.abs(effDy) > Math.max(8, Math.abs(effDx) * 1.15);

        const rightByCentroid = facePresent && centroidDx >= rightThresholdX;
        const rightByTemplate = templateValid && tplDx >= 0.05 * ANALYSIS_W;
        const rightByNose = noseDeltaX !== null && noseDeltaX >= 0.14;
        const rightByAsym =
          asymDelta >= 0.06 &&
          ((facePresent && centroidDx >= 0.025 * ANALYSIS_W) ||
            (templateValid && tplDx >= 0.025 * ANALYSIS_W));

        if (wrongLeft) {
          sustainedFramesRef.current = 0;
          progressRef.current = Math.max(0, progressRef.current - (graceOver ? 14 : 6));
          setWrongDirWarn(graceOver);
          setFeedbackSafe(
            graceOver
              ? "Turn slightly right - you moved left"
              : "Now turn your head right, past center"
          );
        } else if (verticalDom) {
          sustainedFramesRef.current = 0;
          progressRef.current = Math.max(0, progressRef.current - 8);
          setWrongDirWarn(false);
          setFeedbackSafe("Turn side-to-side to the right, not up or down");
        } else if (
          !likelyOcclusion &&
          hasLiveStepMotion &&
          (rightByCentroid || rightByTemplate || rightByNose || rightByAsym)
        ) {
          sustainedFramesRef.current++;
          setWrongDirWarn(false);
          const cap = sustainedFramesRef.current >= 4 ? 100 : 84;
          progressRef.current = Math.min(cap, progressRef.current + 20);
          setFeedbackSafe("Good right turn - hold briefly");
        } else if (effDx >= 0.025 * ANALYSIS_W && !likelyOcclusion && hasLiveStepMotion) {
          sustainedFramesRef.current = Math.max(0, sustainedFramesRef.current - 1);
          progressRef.current = Math.min(24, Math.max(0, progressRef.current - 1));
          setWrongDirWarn(false);
          setFeedbackSafe("Keep turning slightly further right");
        } else {
          sustainedFramesRef.current = 0;
          progressRef.current = Math.max(0, progressRef.current - 5);
          setWrongDirWarn(false);
          setFeedbackSafe(spec.hint);
        }
      } else if (spec.id === "nod") {
        const downThreshold = 0.045 * ANALYSIS_H; // +5.4px
        const absX = Math.abs(effDx);
        const absY = Math.abs(effDy);
        const horizontalReject = absX >= 0.05 * ANALYSIS_W && absX >= absY * 0.85;
        const verticalDom = effDy >= 0.038 * ANALYSIS_H && absY > Math.max(2.5, absX * 1.35);
        const strongDown =
          hasLiveStepMotion &&
          !likelyOcclusion &&
          (effDy >= downThreshold ||
            (noseDeltaY !== null && noseDeltaY >= 0.12) ||
            (verticalDom && vertAsymDelta >= 0.04));

        if (horizontalReject) {
          progressRef.current = Math.max(0, progressRef.current - (graceOver ? 10 : 4));
          setWrongDirWarn(graceOver);
          setFeedbackSafe(
            graceOver
              ? "Nod gently down - avoid turning sideways"
              : "Look back toward center, then nod gently down"
          );
        } else if (nodPhaseRef.current === "await_down") {
          setWrongDirWarn(false);
          if (strongDown) {
            nodDownFramesRef.current++;
            progressRef.current = Math.min(58, progressRef.current + 20);
            if (!nodPeakSnapshotRef.current && video && nodDownFramesRef.current >= 2) {
              nodPeakSnapshotRef.current = captureFrameDataUrl(video, 560, 0.8);
            }
            if (nodDownFramesRef.current >= 2) {
              nodPhaseRef.current = "await_up";
              setFeedbackSafe("Nice nod - now lift your head back up");
            } else {
              setFeedbackSafe("Good - tilt your chin down slightly");
            }
          } else {
            nodDownFramesRef.current = 0;
            progressRef.current = Math.max(0, progressRef.current - 3);
            setFeedbackSafe(spec.hint);
          }
        } else {
          setWrongDirWarn(false);
          // Complete either on returning near neutral OR on sustained vertical-dominant downward nod
          const returnedNeutral = effDy <= 0.035 * ANALYSIS_H;
          if (returnedNeutral) {
            progressRef.current = Math.min(100, progressRef.current + 24);
            setFeedbackSafe("Nice nod - almost done");
          } else if (verticalDom) {
            nodDownFramesRef.current++;
            if (nodDownFramesRef.current >= 6) {
              progressRef.current = Math.min(100, progressRef.current + 20);
            } else {
              progressRef.current = Math.min(82, progressRef.current + 6);
            }
            setFeedbackSafe("Great - lift your head back to center");
          } else {
            progressRef.current = Math.max(40, progressRef.current - 2);
            setFeedbackSafe("Now lift your head back to center");
          }
        }
      } else if (spec.id === "hold") {
        setWrongDirWarn(false);
        const holdTolX = 0.08 * ANALYSIS_W; // ±12.8px
        const holdTolY = 0.08 * ANALYSIS_H; // ±9.6px
        const nearX = Math.abs(effDx) <= holdTolX;
        const nearY = Math.abs(effDy) <= holdTolY;

        if (!facePresent) {
          progressRef.current = Math.max(0, progressRef.current - 6);
          setFeedbackSafe("Look straight into the oval");
        } else if (!nearX) {
          progressRef.current = Math.max(0, progressRef.current - 6);
          setFeedbackSafe(effDx < 0 ? "Turn slightly right to face forward" : "Turn slightly left to face forward");
        } else if (!nearY) {
          progressRef.current = Math.max(0, progressRef.current - 6);
          setFeedbackSafe("Level your head straight at the camera");
        } else if (boxMotion >= 4.5) {
          progressRef.current = Math.max(0, progressRef.current - 5);
          setFeedbackSafe("Good hold - keep still");
        } else {
          progressRef.current = Math.min(100, progressRef.current + 11);
          setFeedbackSafe("Good hold - keep still");
        }
      }

      setProgressSafe(progressRef.current);
      if (progressRef.current >= 100) {
        advanceStep(spec);
      }
    }, FRAME_INTERVAL_MS);

    rafTimerRef.current = interval;
    return () => {
      disposed = true;
      window.clearInterval(interval);
      if (rafTimerRef.current === interval) rafTimerRef.current = null;
    };
  }, [advanceStep, cameraReady, processingProof, setFeedbackSafe, setLightingSafe, setProgressSafe]);

  const restartGestures = () => {
    const nextSeq = buildChallengeSequence();
    setChallenges(nextSeq);
    challengesRef.current = nextSeq;
    stepIdxRef.current = 0;
    setStepIndex(0);
    progressRef.current = 0;
    setProgressSafe(0);
    capturedFramesRef.current = [];
    completedResultsRef.current = [];
    setPreviewStrip([]);
    prevGrayRef.current = null;
    baselineRef.current = null;
    smoothFaceRef.current = null;
    missedFaceFramesRef.current = 0;
    lastFdRef.current = null;
    fdHasHitRef.current = false;
    smoothTplDxRef.current = 0;
    smoothTplDyRef.current = 0;
    sustainedFramesRef.current = 0;
    nodPhaseRef.current = "await_down";
    nodDownFramesRef.current = 0;
    nodPeakSnapshotRef.current = "";
    stepMotionPeakRef.current = 0;
    lightingSamplesRef.current = [];
    finishingRef.current = false;
    setProcessingProof(false);
    setWrongDirWarn(false);
    setLightingSafe("");
    startedAtRef.current = new Date().toISOString();
    stepStartedAtRef.current = Date.now();
    setAllowManual(false);
    setFeedbackSafe(nextSeq[0].hint);
  };

  const clampedProgress = useMemo(() => clamp(progress, 0, 100), [progress]);
  const dashOffset = 100 - clampedProgress;
  const ringStroke = lightingWarn || wrongDirWarn ? WARN_HEX : `var(--accent, ${ACCENT_HEX})`;

  return (
    <div className="kyc-camera-box kyc-liveness-box" role="region" aria-label="Live gesture selfie check">
      <div className="kyc-camera-head">
        <div className="kyc-liveness-title">
          <ObservatoryIcons.ShieldCheck size={15} className="positive" aria-hidden="true" />
          <span>
            Live selfie check · Step {Math.min(stepIndex + 1, challenges.length)}/{challenges.length}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            stopStream();
            onCancel();
          }}
        >
          Close
        </button>
      </div>

      <div className="kyc-liveness-chips" aria-label="Selfie check steps">
        {challenges.map((c, idx) => (
          <span
            key={c.id}
            className={`kyc-liveness-chip ${idx < stepIndex ? "done" : idx === stepIndex ? "active" : ""}`}
          >
            {idx < stepIndex ? "✓" : c.arrow} {c.title}
          </span>
        ))}
      </div>

      <div className="kyc-liveness-stage">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="kyc-camera-video kyc-liveness-video"
        />
        <svg
          className="kyc-liveness-overlay"
          viewBox="0 0 320 240"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <mask id="wave-oval-cut">
              <rect width="320" height="240" fill="white" />
              <ellipse cx="160" cy="120" rx="76" ry="96" fill="black" />
            </mask>
          </defs>
          <rect width="320" height="240" fill="rgba(0,0,0,0.48)" mask="url(#wave-oval-cut)" />
          <ellipse
            cx="160"
            cy="120"
            rx="76"
            ry="96"
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="3"
          />
          <path
            d={OVAL_PROGRESS_PATH}
            pathLength={100}
            fill="none"
            stroke={ringStroke}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray="100"
            strokeDashoffset={dashOffset}
            strokeOpacity={clampedProgress > 0 ? 1 : 0}
            style={{
              transition: "stroke-dashoffset 120ms linear, stroke-opacity 120ms linear, stroke 160ms ease",
            }}
          />
        </svg>
        <div className="kyc-liveness-cue" aria-live="polite">
          <span
            className="kyc-liveness-arrow"
            aria-hidden="true"
            style={{ color: wrongDirWarn ? WARN_HEX : `var(--accent, ${ACCENT_HEX})` }}
          >
            {currentChallenge.arrow}
          </span>
          <strong>{currentChallenge.title}</strong>
          <span className="kyc-liveness-pct" style={{ color: ACCENT_HEX }}>
            {clampedProgress}%
          </span>
        </div>
      </div>

      <p
        className={`kyc-liveness-feedback ${lightingWarn || wrongDirWarn ? "is-warn" : ""}`}
        aria-live="polite"
      >
        {lightingWarn || feedback}
      </p>

      {previewStrip.length > 0 && (
        <div className="kyc-liveness-strip" aria-label="Captured check frames">
          {previewStrip.map((item, i) => (
            <figure key={`${item.label}-${i}`} className="kyc-liveness-thumb">
              <img src={item.dataUrl} alt={item.label} />
              <figcaption>{item.label}</figcaption>
            </figure>
          ))}
        </div>
      )}

      {allowManual && (
        <p className="kyc-liveness-feedback">
          Having trouble with lighting or camera angle? You can take a manual photo instead.
        </p>
      )}

      <div className="kyc-camera-actions">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={restartGestures}
          disabled={processingProof}
        >
          <ObservatoryIcons.RefreshCw size={13} aria-hidden="true" />
          <span>Start over</span>
        </button>
        {allowManual && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={processingProof}
            onClick={() => void finalizeVerification("manual_camera_fallback")}
          >
            {processingProof ? "Saving photo…" : "Take photo manually"}
          </button>
        )}
      </div>
    </div>
  );
};
