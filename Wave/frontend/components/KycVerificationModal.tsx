import React, { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { User } from "../types";
import { ObservatoryIcons } from "./ObservatoryIcons";
import { Modal } from "./PlatformPrimitives";
import { LiveGestureLiveness, type LiveGestureCompletion, type LivenessMetadata } from "./LiveGestureLiveness";

export type KycDocRole = "id_front" | "id_back" | "selfie" | "address_proof" | "ssn_document" | "liveness_proof";
export type KycDocType =
  | "drivers_license"
  | "voters_card"
  | "international_passport"
  | "national_id"
  | "ssn_card";

export interface KycStatusSummary {
  kycStatus: "unverified" | "pending_review" | "verified" | "rejected";
  kycIdStatus?: string;
  kycAddrStatus?: string;
  kycSubmittedAt?: string | null;
  kycReviewedAt?: string | null;
  kycRejectionReason?: string | null;
  submission?: {
    id: number;
    status: string;
    fullLegalName: string;
    documentType: KycDocType;
    documentNumberLast4: string;
    taxIdType: string;
    taxIdLast4: string;
    reviewNote?: string | null;
    createdAt: string;
    documents: Array<{
      id: number;
      role: KycDocRole;
      filename: string;
      mimeType: string;
      byteSize: number;
      capturedVia: string;
    }>;
  } | null;
}

interface CapturedDoc {
  role: KycDocRole;
  filename: string;
  mimeType: string;
  dataUrl: string;
  capturedVia: "upload" | "camera";
}

interface KycVerificationModalProps {
  open: boolean;
  onClose: () => void;
  user: User;
  kycSummary: KycStatusSummary | null;
  onSubmitted: () => Promise<void> | void;
  notify: (msg: string, tone?: "ok" | "err" | "info") => void;
}

const DOC_TYPE_OPTIONS: Array<{ value: KycDocType; label: string; desc: string; needsBack: boolean }> = [
  { value: "drivers_license", label: "Driver's License", desc: "Front & back government license", needsBack: true },
  { value: "voters_card", label: "Voter's Card", desc: "Official voter registration ID", needsBack: true },
  { value: "international_passport", label: "International Passport", desc: "Photo biodata page", needsBack: false },
  { value: "national_id", label: "National ID Card", desc: "National identity / NIN card", needsBack: true },
  { value: "ssn_card", label: "SSN Card + Photo ID", desc: "US Social Security verification", needsBack: false },
];

const SOURCE_OF_FUNDS = [
  "Salary / Employment Income",
  "Business Revenue",
  "Savings & Investments",
  "Crypto Trading Gains",
  "Property / Inheritance",
];

function isUsCountry(country: string): boolean {
  const n = country.trim().toLowerCase();
  return n === "us" || n === "usa" || n === "united states" || n === "united states of america";
}

async function fileToNormalizedDataUrl(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  if (file.type === "application/pdf") {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read PDF file."));
      reader.readAsDataURL(file);
    });
    return { dataUrl, mimeType: "application/pdf" };
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });

  // Downscale large camera photos cleanly so uploads stay fast and encrypted cleanly inside DB
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Invalid image"));
      el.src = rawDataUrl;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    if (scale < 1 || file.size > 1_200_000) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return { dataUrl: canvas.toDataURL("image/jpeg", 0.86), mimeType: "image/jpeg" };
      }
    }
  } catch {
    // Fallback to raw data URL if browser Canvas decode fails (e.g., jsdom tests)
  }
  return { dataUrl: rawDataUrl, mimeType: file.type || "image/jpeg" };
}

export const KycVerificationModal: React.FC<KycVerificationModalProps> = ({
  open,
  onClose,
  user,
  kycSummary,
  onSubmitted,
  notify,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fullLegalName, setFullLegalName] = useState(user.name || "");
  const [dateOfBirth, setDateOfBirth] = useState(user.date_of_birth || "");
  const [nationality, setNationality] = useState(user.country || "United States");
  const [countryOfResidence, setCountryOfResidence] = useState(user.country || "United States");
  const [residentialAddress, setResidentialAddress] = useState("");
  const [city, setCity] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [occupation, setOccupation] = useState("");
  const [sourceOfFunds, setSourceOfFunds] = useState(SOURCE_OF_FUNDS[0]);

  const [documentType, setDocumentType] = useState<KycDocType>("drivers_license");
  const [documentNumber, setDocumentNumber] = useState("");
  const [documentIssuingCountry, setDocumentIssuingCountry] = useState(user.country || "United States");
  const [documentExpiryDate, setDocumentExpiryDate] = useState("");
  const [taxId, setTaxId] = useState("");
  const [livenessConfirmed, setLivenessConfirmed] = useState(false);
  const [livenessMetadata, setLivenessMetadata] = useState<LivenessMetadata | null>(null);
  const [livenessActive, setLivenessActive] = useState(false);

  const [docs, setDocs] = useState<Partial<Record<KycDocRole, CapturedDoc>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formErr, setFormErr] = useState("");

  // Camera state for live ID / Selfie capture
  const [cameraTarget, setCameraTarget] = useState<KycDocRole | null>(null);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraTarget(null);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setLivenessActive(false);
      setFormErr("");
    }
  }, [open]);

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const currentDocMeta = DOC_TYPE_OPTIONS.find((d) => d.value === documentType) || DOC_TYPE_OPTIONS[0];
  const needsBack = currentDocMeta.needsBack;
  const requiresUsSsn = isUsCountry(countryOfResidence) || isUsCountry(nationality) || documentType === "ssn_card";

  const startCamera = async (role: KycDocRole) => {
    setCameraError("");
    stopCamera();
    if (role === "selfie") {
      setLivenessActive(true);
      return;
    }
    setLivenessActive(false);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError("Live camera is unavailable in this browser. Use Upload File instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraTarget(role);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 40);
    } catch (err: any) {
      setCameraError(err?.message || "Camera permission denied. Upload an image file instead.");
    }
  };

  const handleLivenessComplete = (result: LiveGestureCompletion) => {
    setDocs((prev) => ({
      ...prev,
      selfie: {
        role: "selfie",
        filename: "selfie_live_gesture.jpg",
        mimeType: "image/jpeg",
        dataUrl: result.selfieDataUrl,
        capturedVia: "camera",
      },
      ...(result.proofSheetDataUrl
        ? {
            liveness_proof: {
              role: "liveness_proof" as const,
              filename: "liveness_gesture_proof.jpg",
              mimeType: "image/jpeg",
              dataUrl: result.proofSheetDataUrl,
              capturedVia: "camera" as const,
            },
          }
        : {}),
    }));
    setLivenessMetadata(result.metadata);
    setLivenessConfirmed(true);
    setLivenessActive(false);
    setCameraError("");
    notify(
      result.metadata.method === "live_gesture_v1"
        ? "Live gesture check passed — selfie and gesture proof captured."
        : "Selfie captured cleanly from live camera.",
      "ok"
    );
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || !cameraTarget) return;
    const width = video.videoWidth || 960;
    const height = video.videoHeight || 640;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    setDocs((prev) => ({
      ...prev,
      [cameraTarget]: {
        role: cameraTarget,
        filename: `${cameraTarget}_camera.jpg`,
        mimeType: "image/jpeg",
        dataUrl,
        capturedVia: "camera",
      },
    }));
    if (cameraTarget === "selfie") {
      setLivenessConfirmed(true);
    }
    stopCamera();
  };

  const handleFilePick = async (role: KycDocRole, fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    setFormErr("");
    if (file.size > 12 * 1024 * 1024) {
      setFormErr("File is too large. Please select an image or PDF under 12MB.");
      return;
    }
    try {
      const { dataUrl, mimeType } = await fileToNormalizedDataUrl(file);
      setDocs((prev) => {
        const next: Partial<Record<KycDocRole, CapturedDoc>> = {
          ...prev,
          [role]: {
            role,
            filename: file.name || `${role}.jpg`,
            mimeType,
            dataUrl,
            capturedVia: "upload",
          },
        };
        if (role === "selfie") delete next.liveness_proof;
        return next;
      });
      if (role === "selfie") {
        setLivenessMetadata(null);
      }
    } catch (err: any) {
      setFormErr(err?.message || "Could not process selected file.");
    }
  };

  const validateStep1 = (): string | null => {
    if (!fullLegalName.trim() || !dateOfBirth || !nationality.trim() || !countryOfResidence.trim()) {
      return "Complete your full legal name, date of birth, nationality, and country of residence.";
    }
    if (!residentialAddress.trim() || !city.trim() || !postalCode.trim()) {
      return "Complete your street address, city, and postal code.";
    }
    const dob = new Date(dateOfBirth).getTime();
    if (!Number.isFinite(dob) || (Date.now() - dob) / (1000 * 60 * 60 * 24 * 365.25) < 18) {
      return "You must be at least 18 years old to verify an account on Wave.";
    }
    return null;
  };

  const validateStep2 = (): string | null => {
    if (!documentNumber.trim() || documentNumber.trim().length < 4) {
      return "Enter a valid government ID number.";
    }
    const cleanedTax = taxId.replace(/[\s-]/g, "");
    if (requiresUsSsn) {
      if (!/^\d{9}$/.test(cleanedTax)) {
        return "A valid 9-digit Social Security Number (SSN) is required for US verification.";
      }
    } else if (cleanedTax.length < 4) {
      return "Enter your National ID / NIN / Tax Identification Number.";
    }
    if (!docs.id_front) return "Upload or capture the front image of your government ID.";
    if (needsBack && !docs.id_back) return `Upload or capture the back image of your ${currentDocMeta.label}.`;
    if (!docs.address_proof) return "Upload your proof of residential address (utility bill or bank statement).";
    return null;
  };

  const handleNext = () => {
    setFormErr("");
    if (step === 1) {
      const err = validateStep1();
      if (err) {
        setFormErr(err);
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      const err = validateStep2();
      if (err) {
        setFormErr(err);
        return;
      }
      setStep(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr("");
    const err1 = validateStep1();
    if (err1) {
      setStep(1);
      setFormErr(err1);
      return;
    }
    const err2 = validateStep2();
    if (err2) {
      setStep(2);
      setFormErr(err2);
      return;
    }
    if (!docs.selfie) {
      setFormErr("Capture a live selfie photo (or upload a clear selfie image) for biometric review.");
      return;
    }
    if (!livenessConfirmed) {
      setFormErr("Confirm that your selfie matches your government photo ID.");
      return;
    }

    setSubmitting(true);
    try {
      const payloadDocs = Object.values(docs)
        .filter((d): d is CapturedDoc => Boolean(d))
        .map((d) => ({
          role: d.role,
          filename: d.filename,
          dataUrl: d.dataUrl,
          capturedVia: d.capturedVia,
        }));

      await api.post("/kyc/submit", {
        fullLegalName: fullLegalName.trim(),
        dateOfBirth,
        nationality: nationality.trim(),
        countryOfResidence: countryOfResidence.trim(),
        residentialAddress: residentialAddress.trim(),
        city: city.trim(),
        postalCode: postalCode.trim(),
        occupation: occupation.trim() || "Private Investor",
        sourceOfFunds,
        documentType,
        documentNumber: documentNumber.trim(),
        documentIssuingCountry: documentIssuingCountry.trim() || countryOfResidence.trim(),
        documentExpiryDate,
        taxId: taxId.trim(),
        taxIdType: requiresUsSsn ? "SSN" : "National / Tax ID",
        livenessConfirmed,
        livenessMetadata: livenessMetadata || undefined,
        documents: payloadDocs,
      });

      notify("KYC dossier encrypted and sent to compliance admins for review.", "ok");
      await onSubmitted();
      onClose();
    } catch (err: any) {
      setFormErr(err?.message || "KYC submission failed. Please review your details and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const kycStatus = kycSummary?.kycStatus || user.kycStatus || "unverified";

  const renderDocSlot = (role: KycDocRole, label: string, hint: string, allowCamera = true) => {
    const doc = docs[role];
    const isPdf = doc?.mimeType === "application/pdf";
    return (
      <div className="kyc-doc-slot" key={role}>
        <div className="kyc-doc-slot-head">
          <div>
            <div className="kyc-doc-slot-title">{label}</div>
            <div className="kyc-doc-slot-hint">{hint}</div>
          </div>
          {doc && (
            <span className="pill green">
              <ObservatoryIcons.CheckCircle2 size={12} aria-hidden="true" />
              <span>{doc.capturedVia === "camera" ? "Camera" : "Ready"}</span>
            </span>
          )}
        </div>
        {doc && !isPdf && (
          <div className="kyc-doc-preview">
            <img src={doc.dataUrl} alt={label} />
          </div>
        )}
        {doc && isPdf && (
          <div className="kyc-doc-pdf-pill">
            <ObservatoryIcons.FileCheck2 size={14} aria-hidden="true" />
            <span>{doc.filename}</span>
          </div>
        )}
        <div className="kyc-doc-actions">
          <label className="btn btn-secondary btn-sm kyc-upload-label">
            <ObservatoryIcons.Upload size={13} aria-hidden="true" />
            <span>{doc ? "Replace File" : "Upload File"}</span>
            <input
              type="file"
              accept={role === "selfie" ? "image/*" : "image/*,.pdf"}
              onChange={(e) => handleFilePick(role, e.target.files)}
              hidden
            />
          </label>
          {allowCamera && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => startCamera(role)}
            >
              <ObservatoryIcons.UserCheck size={13} aria-hidden="true" />
              <span>{role === "selfie" ? "Start Live Gestures" : "Take Photo"}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <Modal open={open} onClose={onClose} title="Identity & Compliance Verification (KYC)">
      <div className="kyc-modal-content">
        <div className="kyc-vault-banner">
          <ObservatoryIcons.Lock size={15} aria-hidden="true" />
          <div>
            <strong>AES-256-GCM Encrypted KYC Vault</strong>
            <div className="kyc-vault-sub">
              Documents are encrypted at rest and inspected directly by Wave Compliance Admins. Verified accounts unlock deposits, trading, copy-strategies, and withdrawals.
            </div>
          </div>
        </div>

        {kycStatus === "pending_review" && (
          <div className="kyc-status-alert kyc-status-pending">
            <ObservatoryIcons.Clock size={15} aria-hidden="true" />
            <div>
              <strong>Pending Admin Review</strong> — Submitted{" "}
              {kycSummary?.submission?.createdAt || "recently"}. Submitting again will update your queue dossier.
            </div>
          </div>
        )}

        {kycStatus === "rejected" && (
          <div className="kyc-status-alert kyc-status-rejected">
            <ObservatoryIcons.AlertTriangle size={15} aria-hidden="true" />
            <div>
              <strong>Action Required: Previous KYC Rejected</strong> —{" "}
              {kycSummary?.kycRejectionReason ||
                kycSummary?.submission?.reviewNote ||
                "Please upload clear, uncropped documents matching your legal identity."}
            </div>
          </div>
        )}

        {kycStatus === "verified" ? (
          <div className="kyc-verified-box">
            <ObservatoryIcons.ShieldCheck size={28} aria-hidden="true" />
            <div className="kyc-verified-title">Identity Verified</div>
            <p className="kyc-verified-desc">
              Your account is cleared for full platform access, including Card & Crypto deposits, U.S. stock & crypto execution, and 24-hour guarded withdrawals.
            </p>
            <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
              Return to Workspace
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <div className="kyc-stepper" role="tablist" aria-label="KYC steps">
              {[
                { id: 1 as const, label: "1. Identity & Address" },
                { id: 2 as const, label: "2. Gov ID & SSN" },
                { id: 3 as const, label: "3. Live Selfie & Submit" },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={step === s.id}
                  className={`kyc-step-pill ${step === s.id ? "active" : step > s.id ? "done" : ""}`}
                  onClick={() => {
                    setFormErr("");
                    setStep(s.id);
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {livenessActive && (
              <LiveGestureLiveness
                onComplete={handleLivenessComplete}
                onCancel={() => setLivenessActive(false)}
                onError={(msg) => {
                  setLivenessActive(false);
                  setCameraError(msg);
                }}
              />
            )}

            {cameraTarget && !livenessActive && (
              <div className="kyc-camera-box">
                <div className="kyc-camera-head">
                  <span>
                    Live Camera Capture:{" "}
                    <strong>{cameraTarget === "selfie" ? "Selfie Verification" : cameraTarget.replace("_", " ").toUpperCase()}</strong>
                  </span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={stopCamera}>
                    Close Camera
                  </button>
                </div>
                <video ref={videoRef} playsInline muted autoPlay className="kyc-camera-video" />
                <div className="kyc-camera-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={captureFromCamera}>
                    Capture Snapshot
                  </button>
                </div>
              </div>
            )}

            {cameraError && <div className="kyc-error-msg">{cameraError}</div>}

            {step === 1 && (
              <div className="kyc-step-body">
                <div className="kyc-grid-2">
                  <div className="fg">
                    <label htmlFor="kyc-legal-name">Full Legal Name</label>
                    <input
                      id="kyc-legal-name"
                      type="text"
                      value={fullLegalName}
                      onChange={(e) => setFullLegalName(e.target.value)}
                      placeholder="Exactly as shown on government ID"
                      required
                    />
                  </div>
                  <div className="fg">
                    <label htmlFor="kyc-dob">Date of Birth (18+)</label>
                    <input
                      id="kyc-dob"
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="kyc-grid-2">
                  <div className="fg">
                    <label htmlFor="kyc-nationality">Nationality / Citizenship</label>
                    <input
                      id="kyc-nationality"
                      type="text"
                      value={nationality}
                      onChange={(e) => setNationality(e.target.value)}
                      placeholder="e.g. United States"
                      required
                    />
                  </div>
                  <div className="fg">
                    <label htmlFor="kyc-country">Country of Residence</label>
                    <input
                      id="kyc-country"
                      type="text"
                      value={countryOfResidence}
                      onChange={(e) => setCountryOfResidence(e.target.value)}
                      placeholder="e.g. United States"
                      required
                    />
                  </div>
                </div>
                <div className="fg">
                  <label htmlFor="kyc-address">Residential Street Address</label>
                  <input
                    id="kyc-address"
                    type="text"
                    value={residentialAddress}
                    onChange={(e) => setResidentialAddress(e.target.value)}
                    placeholder="House / Apt number, street name"
                    required
                  />
                </div>
                <div className="kyc-grid-2">
                  <div className="fg">
                    <label htmlFor="kyc-city">City</label>
                    <input
                      id="kyc-city"
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      required
                    />
                  </div>
                  <div className="fg">
                    <label htmlFor="kyc-zip">Postal / ZIP Code</label>
                    <input
                      id="kyc-zip"
                      type="text"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="kyc-grid-2">
                  <div className="fg">
                    <label htmlFor="kyc-occupation">Occupation</label>
                    <input
                      id="kyc-occupation"
                      type="text"
                      value={occupation}
                      onChange={(e) => setOccupation(e.target.value)}
                      placeholder="e.g. Software Engineer"
                    />
                  </div>
                  <div className="fg">
                    <label htmlFor="kyc-funds">Source of Funds</label>
                    <select
                      id="kyc-funds"
                      value={sourceOfFunds}
                      onChange={(e) => setSourceOfFunds(e.target.value)}
                    >
                      {SOURCE_OF_FUNDS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="kyc-step-body">
                <div className="kyc-doc-type-grid">
                  {DOC_TYPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`kyc-doc-type-card ${documentType === opt.value ? "active" : ""}`}
                      onClick={() => setDocumentType(opt.value)}
                    >
                      <span className="kyc-doc-type-name">{opt.label}</span>
                      <span className="kyc-doc-type-desc">{opt.desc}</span>
                    </button>
                  ))}
                </div>

                <div className="kyc-grid-2">
                  <div className="fg">
                    <label htmlFor="kyc-doc-num">{currentDocMeta.label} Number</label>
                    <input
                      id="kyc-doc-num"
                      type="text"
                      value={documentNumber}
                      onChange={(e) => setDocumentNumber(e.target.value)}
                      placeholder="Enter full document number"
                      required
                    />
                  </div>
                  <div className="fg">
                    <label htmlFor="kyc-doc-country">Issuing Country</label>
                    <input
                      id="kyc-doc-country"
                      type="text"
                      value={documentIssuingCountry}
                      onChange={(e) => setDocumentIssuingCountry(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="kyc-grid-2">
                  <div className="fg">
                    <label htmlFor="kyc-doc-exp">Document Expiry Date</label>
                    <input
                      id="kyc-doc-exp"
                      type="date"
                      value={documentExpiryDate}
                      onChange={(e) => setDocumentExpiryDate(e.target.value)}
                    />
                  </div>
                  <div className="fg">
                    <label htmlFor="kyc-tax-id">
                      {requiresUsSsn ? "Social Security Number (SSN — 9 digits)" : "National ID / NIN / Tax ID"}
                    </label>
                    <input
                      id="kyc-tax-id"
                      type="password"
                      inputMode={requiresUsSsn ? "numeric" : "text"}
                      autoComplete="off"
                      value={taxId}
                      onChange={(e) => setTaxId(e.target.value)}
                      placeholder={requiresUsSsn ? "XXX-XX-XXXX" : "Tax / National ID"}
                      required
                    />
                  </div>
                </div>

                <div className="kyc-slots-grid">
                  {renderDocSlot("id_front", `${currentDocMeta.label} — Front`, "Clear photo with all 4 corners visible")}
                  {needsBack &&
                    renderDocSlot("id_back", `${currentDocMeta.label} — Back`, "Reverse side barcode / MRZ visible")}
                  {renderDocSlot(
                    "address_proof",
                    "Proof of Residential Address",
                    "Utility bill, lease, or bank statement (< 90 days)",
                    true
                  )}
                  {documentType === "ssn_card" &&
                    renderDocSlot("ssn_document", "SSN Card Photo (Optional)", "Additional SSN verification image")}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="kyc-step-body">
                <div className="kyc-selfie-instructions">
                  <ObservatoryIcons.ShieldCheck size={16} aria-hidden="true" />
                  <div>
                    <strong>Biometric Live Gesture Check</strong>
                    <div className="kyc-vault-sub">
                      Complete a quick 3-step live camera check (center, turn head, hold steady) so Wave Compliance receives your live selfie and encrypted gesture proof sheet.
                    </div>
                  </div>
                </div>

                {!livenessActive && !docs.selfie && (
                  <button
                    type="button"
                    className="btn btn-primary btn-full"
                    onClick={() => void startCamera("selfie")}
                  >
                    <ObservatoryIcons.UserCheck size={15} aria-hidden="true" />
                    <span>Start Live Gesture Camera Check</span>
                  </button>
                )}

                {renderDocSlot("selfie", "Live Selfie Photo", "Face centered, good lighting, no sunglasses or mask", true)}

                {docs.liveness_proof && (
                  <div className="kyc-doc-slot">
                    <div className="kyc-doc-slot-head">
                      <div>
                        <div className="kyc-doc-slot-title">Gesture Proof Sheet</div>
                        <div className="kyc-doc-slot-hint">
                          {livenessMetadata?.method === "live_gesture_v1"
                            ? `${livenessMetadata.challenges.length} live gesture challenges passed · ${Math.max(1, Math.round(livenessMetadata.durationMs / 1000))}s`
                            : "Live camera fallback capture attached"}
                        </div>
                      </div>
                      <span className="pill green">
                        <ObservatoryIcons.CheckCircle2 size={12} aria-hidden="true" />
                        <span>Verified</span>
                      </span>
                    </div>
                    <div className="kyc-doc-preview">
                      <img src={docs.liveness_proof.dataUrl} alt="Live gesture verification proof sheet" />
                    </div>
                  </div>
                )}

                <label className="kyc-attestation">
                  <input
                    type="checkbox"
                    checked={livenessConfirmed}
                    onChange={(e) => setLivenessConfirmed(e.target.checked)}
                  />
                  <span>
                    I certify that the submitted documents and live photo belong exclusively to me and are authentic, unaltered records.
                  </span>
                </label>

                <div className="kyc-review-summary">
                  <div>
                    <span>Legal Name:</span> <strong>{fullLegalName}</strong>
                  </div>
                  <div>
                    <span>Document:</span>{" "}
                    <strong>
                      {currentDocMeta.label} (••••{documentNumber.slice(-4) || "----"})
                    </strong>
                  </div>
                  <div>
                    <span>{requiresUsSsn ? "SSN:" : "Tax / NIN:"}</span>{" "}
                    <strong>••••{taxId.replace(/[\s-]/g, "").slice(-4) || "----"}</strong>
                  </div>
                  <div>
                    <span>Files Attached:</span> <strong>{Object.keys(docs).length} encrypted file(s)</strong>
                  </div>
                </div>
              </div>
            )}

            {formErr && (
              <div className="kyc-error-msg" role="alert">
                {formErr}
              </div>
            )}

            <div className="kyc-modal-footer">
              {step > 1 ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setFormErr("");
                    setStep((s) => (s === 3 ? 2 : 1));
                  }}
                >
                  <ObservatoryIcons.ArrowLeft size={14} aria-hidden="true" />
                  <span>Back</span>
                </button>
              ) : (
                <button type="button" className="btn btn-ghost" onClick={onClose}>
                  Cancel
                </button>
              )}

              {step < 3 ? (
                <button type="button" className="btn btn-primary" onClick={handleNext}>
                  <span>Continue</span>
                  <ObservatoryIcons.ArrowRight size={14} aria-hidden="true" />
                </button>
              ) : (
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  <ObservatoryIcons.Lock size={14} aria-hidden="true" />
                  <span>{submitting ? "Encrypting & Uploading…" : "Submit KYC to Vault"}</span>
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
