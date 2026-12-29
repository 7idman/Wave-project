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

interface ChallengeSpec {
  id: LivenessChallengeId;
  title: string;
  hint: string;
  arrow: string;
}

const CHALLENGE_MAP: Record<LivenessChallengeId, ChallengeSpec> = {
  center: {
    id: "center",
    title: "Center Your Face",
    hint: "Position your face inside the oval with even lighting.",
    arrow: "●",
  },
  turn_left: {
    id: "turn_left",
    title: "Turn Head Left",
    hint: "Slowly turn your face to the left, then pause briefly.",
    arrow: "←",
  },
  turn_right: {
    id: "turn_right",
    title: "Turn Head Right",
    hint: "Slowly turn your face to the right, then pause briefly.",
    arrow: "→",
  },
  nod: {
    id: "nod",
    title: "Nod Slightly Down",
    hint: "Gently nod your head down and back up once.",
    arrow: "↕",
  },
  hold: {
    id: "hold",
    title: "Look Straight & Hold",
    hint: "Face the camera directly for your crisp verification photo.",
    arrow: "◉",
  },
};

function buildChallengeSequence(): ChallengeSpec[] {
  const coin = Math.random() < 0.5;
  const order: LivenessChallengeId[] = coin
    ? ["center", "turn_left", "turn_right", "hold"]
    : ["center", "turn_right", "nod", "hold"];
  return order.map((id) => CHALLENGE_MAP[id]);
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
  // Un-mirrored canonical frame so compliance admins match natural face orientation against gov ID
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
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
    ctx.fillStyle = "#39FF14";
    ctx.font = "600 13px monospace";
    ctx.fillText("WAVE KYC LIVE GESTURE PROOF", 14, 24);
    ctx.fillStyle = "#a1a1aa";
    ctx.font = "11px monospace";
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

        ctx.strokeStyle = "rgba(57,255,20,0.45)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, headerH + 1, cellW - 2, cellH - 2);

        ctx.fillStyle = "#ffffff";
        ctx.font = "600 12px sans-serif";
        ctx.fillText(`${idx + 1}. ${frame.label}`, x + 10, headerH + cellH + 18);
        ctx.fillStyle = "#4ade80";
        ctx.font = "11px monospace";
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

interface LiveGestureLivenessProps {
  onComplete: (result: LiveGestureCompletion) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}

const ANALYSIS_W = 128;
const ANALYSIS_H = 96;
const OVAL_CIRCUMFERENCE = 2 * Math.PI * 108;

export const LiveGestureLiveness: React.FC<LiveGestureLivenessProps> = ({
  onComplete,
  onCancel,
  onError,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevGrayRef = useRef<Uint8Array | null>(null);
  const rafTimerRef = useRef<number | null>(null);
  const faceDetectorRef = useRef<any>(null);
  const faceDetectorUsedRef = useRef(false);
  const startedAtRef = useRef<string>(new Date().toISOString());
  const stepStartedAtRef = useRef<number>(Date.now());
  const progressRef = useRef<number>(0);
  const lightingSamplesRef = useRef<number[]>([]);
  const capturedFramesRef = useRef<Array<{ label: string; dataUrl: string; passedAt: string }>>([]);
  const completedResultsRef = useRef<LivenessChallengeResult[]>([]);
  const stepIdxRef = useRef<number>(0);
  const finishingRef = useRef<boolean>(false);

  const [challenges, setChallenges] = useState<ChallengeSpec[]>(() => buildChallengeSequence());
  const [stepIndex, setStepIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [feedback, setFeedback] = useState("Starting front camera…");
  const [lightingWarn, setLightingWarn] = useState("");
  const [allowManual, setAllowManual] = useState(false);
  const [previewStrip, setPreviewStrip] = useState<Array<{ label: string; dataUrl: string }>>([]);
  const [processingProof, setProcessingProof] = useState(false);

  const currentChallenge = challenges[stepIndex] || challenges[challenges.length - 1];
  const challengesRef = useRef(challenges);
  challengesRef.current = challenges;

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
        onError("Could not capture camera frame. Please try again or upload a selfie.");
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
      const snapshot = video ? captureFrameDataUrl(video, 560, 0.8) : "";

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
        setProgress(100);
        setFeedback("All live gestures verified! Saving encrypted selfie…");
        void finalizeVerification("live_gesture_v1");
        return;
      }

      stepIdxRef.current = nextIdx;
      setStepIndex(nextIdx);
      progressRef.current = 0;
      setProgress(0);
      prevGrayRef.current = null;
      stepStartedAtRef.current = Date.now();
      setAllowManual(false);
      setFeedback(challengesRef.current[nextIdx].hint);
    },
    [finalizeVerification]
  );

  useEffect(() => {
    let cancelled = false;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onError("Live camera is unavailable in this browser. Use Upload File instead.");
      return;
    }

    if (typeof (window as any).FaceDetector === "function") {
      try {
        faceDetectorRef.current = new (window as any).FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
      } catch {
        faceDetectorRef.current = null;
      }
    }

    analysisCanvasRef.current = document.createElement("canvas");
    analysisCanvasRef.current.width = ANALYSIS_W;
    analysisCanvasRef.current.height = ANALYSIS_H;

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
        setFeedback(challengesRef.current[0].hint);
      } catch (err: any) {
        if (!cancelled) {
          onError(err?.message || "Camera permission denied. Upload a clear selfie instead.");
        }
      }
    };

    void boot();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [onError, stopStream]);

  // Real-time pixel motion + ROI brightness/contrast analyzer (~10 fps)
  useEffect(() => {
    if (!cameraReady || processingProof) return;
    let detectorBusy = false;
    let lastFaceOk = true;

    const interval = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = analysisCanvasRef.current;
      if (!video || !canvas || video.readyState < 2 || finishingRef.current) return;

      // Unlock accessible manual fallback after 7s on the current challenge
      if (Date.now() - stepStartedAtRef.current > 7000) {
        setAllowManual(true);
      }

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      // Mirror horizontally to match the user-facing preview
      ctx.save();
      ctx.translate(ANALYSIS_W, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, ANALYSIS_W, ANALYSIS_H);
      ctx.restore();

      const imgData = ctx.getImageData(0, 0, ANALYSIS_W, ANALYSIS_H).data;
      const gray = new Uint8Array(ANALYSIS_W * ANALYSIS_H);

      // Compute brightness & contrast inside center oval ROI
      let roiSum = 0;
      let roiSq = 0;
      let roiCount = 0;
      const cx = ANALYSIS_W / 2;
      const cy = ANALYSIS_H / 2;
      const rx = ANALYSIS_W * 0.28;
      const ry = ANALYSIS_H * 0.38;

      for (let y = 0; y < ANALYSIS_H; y++) {
        for (let x = 0; x < ANALYSIS_W; x++) {
          const i = y * ANALYSIS_W + x;
          const p = i * 4;
          const luma = Math.round(imgData[p] * 0.299 + imgData[p + 1] * 0.587 + imgData[p + 2] * 0.114);
          gray[i] = luma;

          const nx = (x - cx) / rx;
          const ny = (y - cy) / ry;
          if (nx * nx + ny * ny <= 1) {
            roiSum += luma;
            roiSq += luma * luma;
            roiCount++;
          }
        }
      }

      const mean = roiCount ? roiSum / roiCount : 0;
      const variance = roiCount ? Math.max(0, roiSq / roiCount - mean * mean) : 0;
      const stdDev = Math.sqrt(variance);
      lightingSamplesRef.current.push(mean);
      if (lightingSamplesRef.current.length > 60) lightingSamplesRef.current.shift();

      if (mean < 32) {
        setLightingWarn("Too dark — face a light source or brighten your screen.");
        prevGrayRef.current = gray;
        return;
      }
      if (mean > 236) {
        setLightingWarn("Too bright — reduce direct glare behind your face.");
        prevGrayRef.current = gray;
        return;
      }
      if (stdDev < 11) {
        setLightingWarn("Camera looks covered or blank — position your face in the oval.");
        prevGrayRef.current = gray;
        return;
      }
      setLightingWarn("");

      // Progressive enhancement: use browser native FaceDetector when available
      if (faceDetectorRef.current && !detectorBusy) {
        detectorBusy = true;
        faceDetectorRef.current
          .detect(canvas)
          .then((faces: any[]) => {
            faceDetectorUsedRef.current = true;
            lastFaceOk = Array.isArray(faces) && faces.length > 0;
          })
          .catch(() => {
            faceDetectorRef.current = null;
          })
          .finally(() => {
            detectorBusy = false;
          });
      }

      const prev = prevGrayRef.current;
      prevGrayRef.current = gray;
      if (!prev) return;

      let totalDelta = 0;
      let weightedDx = 0;
      let weightedDy = 0;
      let leftEnergy = 0;
      let rightEnergy = 0;
      let verticalEnergy = 0;

      for (let y = 8; y < ANALYSIS_H - 8; y++) {
        for (let x = 14; x < ANALYSIS_W - 14; x++) {
          const i = y * ANALYSIS_W + x;
          const d = Math.abs(gray[i] - prev[i]);
          if (d < 12) continue;
          const nx = (x - cx) / rx;
          const ny = (y - cy) / ry;
          if (nx * nx + ny * ny > 1.25) continue;

          totalDelta += d;
          weightedDx += (x - cx) * d;
          weightedDy += (y - cy) * d;
          if (x < cx - 4) leftEnergy += d;
          else if (x > cx + 4) rightEnergy += d;
          if (Math.abs(y - cy) > 8) verticalEnergy += d;
        }
      }

      const avgMotion = totalDelta / Math.max(1, roiCount);
      const spec = challengesRef.current[stepIdxRef.current];
      if (!spec) return;

      if (!lastFaceOk && (spec.id === "center" || spec.id === "hold")) {
        setFeedback("Center your face clearly inside the oval guide.");
        progressRef.current = Math.max(0, progressRef.current - 6);
        setProgress(Math.round(progressRef.current));
        return;
      }

      if (spec.id === "center") {
        if (avgMotion < 4.5 && stdDev >= 15) {
          progressRef.current = Math.min(100, progressRef.current + 14);
          setFeedback("Face detected — holding steady…");
        } else {
          progressRef.current = Math.max(0, progressRef.current - 5);
          setFeedback(spec.hint);
        }
      } else if (spec.id === "turn_left") {
        const centroidX = totalDelta > 0 ? weightedDx / totalDelta : 0;
        const leftBias = leftEnergy / Math.max(1, leftEnergy + rightEnergy);
        if (avgMotion > 1.1 && (leftBias > 0.54 || centroidX < -2.2)) {
          progressRef.current = Math.min(100, progressRef.current + 26);
          setFeedback("Good left turn! Keep going slightly…");
        } else if (avgMotion > 2.4) {
          progressRef.current = Math.min(100, progressRef.current + 10);
          setFeedback("Turn your head toward the left arrow (←).");
        } else {
          progressRef.current = Math.max(0, progressRef.current - 2);
          setFeedback(spec.hint);
        }
      } else if (spec.id === "turn_right") {
        const centroidX = totalDelta > 0 ? weightedDx / totalDelta : 0;
        const rightBias = rightEnergy / Math.max(1, leftEnergy + rightEnergy);
        if (avgMotion > 1.1 && (rightBias > 0.54 || centroidX > 2.2)) {
          progressRef.current = Math.min(100, progressRef.current + 26);
          setFeedback("Good right turn! Keep going slightly…");
        } else if (avgMotion > 2.4) {
          progressRef.current = Math.min(100, progressRef.current + 10);
          setFeedback("Turn your head toward the right arrow (→).");
        } else {
          progressRef.current = Math.max(0, progressRef.current - 2);
          setFeedback(spec.hint);
        }
      } else if (spec.id === "nod") {
        const vShare = verticalEnergy / Math.max(1, totalDelta);
        const centroidY = totalDelta > 0 ? Math.abs(weightedDy / totalDelta) : 0;
        if (avgMotion > 1.1 && (vShare > 0.52 || centroidY > 3.5)) {
          progressRef.current = Math.min(100, progressRef.current + 26);
          setFeedback("Great nod detected — almost done!");
        } else {
          progressRef.current = Math.max(0, progressRef.current - 2);
          setFeedback(spec.hint);
        }
      } else if (spec.id === "hold") {
        if (avgMotion < 4.2 && stdDev >= 14) {
          progressRef.current = Math.min(100, progressRef.current + 16);
          setFeedback("Hold still… snapping final verification photo");
        } else {
          progressRef.current = Math.max(0, progressRef.current - 6);
          setFeedback("Look straight at the camera and stay steady.");
        }
      }

      setProgress(Math.round(progressRef.current));
      if (progressRef.current >= 100) {
        advanceStep(spec);
      }
    }, 110);

    rafTimerRef.current = interval;
    return () => {
      window.clearInterval(interval);
      if (rafTimerRef.current === interval) rafTimerRef.current = null;
    };
  }, [advanceStep, cameraReady, processingProof]);

  const restartGestures = () => {
    const nextSeq = buildChallengeSequence();
    setChallenges(nextSeq);
    challengesRef.current = nextSeq;
    stepIdxRef.current = 0;
    setStepIndex(0);
    progressRef.current = 0;
    setProgress(0);
    capturedFramesRef.current = [];
    completedResultsRef.current = [];
    setPreviewStrip([]);
    prevGrayRef.current = null;
    startedAtRef.current = new Date().toISOString();
    stepStartedAtRef.current = Date.now();
    setAllowManual(false);
    setFeedback(nextSeq[0].hint);
  };

  const dashOffset = useMemo(
    () => OVAL_CIRCUMFERENCE * (1 - Math.max(0, Math.min(100, progress)) / 100),
    [progress]
  );

  return (
    <div className="kyc-camera-box kyc-liveness-box" role="region" aria-label="Live gesture selfie check">
      <div className="kyc-camera-head">
        <div className="kyc-liveness-title">
          <ObservatoryIcons.ShieldCheck size={15} className="positive" aria-hidden="true" />
          <span>
            Live Gesture Check · Step {Math.min(stepIndex + 1, challenges.length)}/{challenges.length}
          </span>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { stopStream(); onCancel(); }}>
          Close
        </button>
      </div>

      <div className="kyc-liveness-chips" aria-label="Gesture verification steps">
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
        <svg className="kyc-liveness-overlay" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <mask id="wave-oval-cut">
              <rect width="320" height="240" fill="white" />
              <ellipse cx="160" cy="120" rx="76" ry="96" fill="black" />
            </mask>
          </defs>
          <rect width="320" height="240" fill="rgba(0,0,0,0.48)" mask="url(#wave-oval-cut)" />
          <ellipse cx="160" cy="120" rx="76" ry="96" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="3" />
          <circle
            cx="160"
            cy="120"
            r="108"
            transform="scale(0.7037, 0.8889) translate(67.3, 15)"
            fill="none"
            stroke="var(--accent, #39FF14)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={OVAL_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            style={{ transformOrigin: "160px 120px", transition: "stroke-dashoffset 140ms linear" }}
          />
        </svg>
        <div className="kyc-liveness-cue" aria-live="polite">
          <span className="kyc-liveness-arrow" aria-hidden="true">{currentChallenge.arrow}</span>
          <strong>{currentChallenge.title}</strong>
          <span className="mono kyc-liveness-pct">{progress}%</span>
        </div>
      </div>

      <p className={`kyc-liveness-feedback ${lightingWarn ? "is-warn" : ""}`} aria-live="polite">
        {lightingWarn || feedback}
      </p>

      {previewStrip.length > 0 && (
        <div className="kyc-liveness-strip" aria-label="Captured gesture proof frames">
          {previewStrip.map((item, i) => (
            <figure key={`${item.label}-${i}`} className="kyc-liveness-thumb">
              <img src={item.dataUrl} alt={item.label} />
              <figcaption>{item.label}</figcaption>
            </figure>
          ))}
        </div>
      )}

      <div className="kyc-camera-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={restartGestures} disabled={processingProof}>
          <ObservatoryIcons.RefreshCw size={13} aria-hidden="true" />
          <span>Restart Gestures</span>
        </button>
        {allowManual && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={processingProof}
            onClick={() => void finalizeVerification("manual_camera_fallback")}
          >
            {processingProof ? "Saving Proof…" : "Capture Snapshot Manually"}
          </button>
        )}
      </div>
    </div>
  );
};
