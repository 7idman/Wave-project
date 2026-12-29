/**
 * routes/kyc.js
 * Custom KYC Vault API:
 *   GET  /api/kyc/status — Current user's KYC state + submission metadata (masked PII)
 *   POST /api/kyc/submit — Submit full KYC identity form, SSN/Tax ID, and live/uploaded documents
 */

const crypto = require("crypto");
const router = require("express").Router();
const { queryOne, queryAll, withTransaction } = require("../db");
const { encryptBuffer, encryptText } = require("../services/vaultCrypto");
const { notifyAdmins } = require("../services/push");
const { logSecurityEvent } = require("../middleware/security");
const { checkAndRecord } = require("../services/rateLimit");

const VALID_DOC_TYPES = new Set([
  "drivers_license",
  "voters_card",
  "international_passport",
  "national_id",
  "ssn_card",
]);
const VALID_DOC_ROLES = new Set(["id_front", "id_back", "selfie", "address_proof", "ssn_document", "liveness_proof"]);
const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"]);
const MAX_DOC_BYTES = 8 * 1024 * 1024; // 8 MB per uploaded/captured file

const DOC_LABELS = {
  drivers_license: "Driver's License",
  voters_card: "Voter's Card",
  international_passport: "International Passport",
  national_id: "National ID",
  ssn_card: "SSN Card",
};

function cleanStr(val, max = 160) {
  return String(val || "")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, max);
}

function isUnitedStates(country = "") {
  const norm = String(country || "").trim().toLowerCase();
  return norm === "us" || norm === "usa" || norm === "united states" || norm === "united states of america";
}

function hasValidMagicBytes(mime, buffer) {
  if (!buffer || buffer.length < 4) return false;
  if (mime === "image/jpeg") return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mime === "image/png") return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  if (mime === "image/webp") return buffer.length >= 12 && buffer.slice(0, 4).toString("ascii") === "RIFF" && buffer.slice(8, 12).toString("ascii") === "WEBP";
  if (mime === "application/pdf") return buffer.slice(0, 4).toString("ascii") === "%PDF";
  return true;
}

function sanitizeLivenessMetadata(raw) {
  if (!raw || typeof raw !== "object") return null;
  const method = raw.method === "live_gesture_v1" ? "live_gesture_v1" : "manual_camera_fallback";
  const challenges = Array.isArray(raw.challenges)
    ? raw.challenges.slice(0, 8).map(c => ({
        id: cleanStr(c?.id, 30),
        label: cleanStr(c?.label, 60),
        passedAt: cleanStr(c?.passedAt, 40),
      })).filter(c => c.id)
    : [];
  return JSON.stringify({
    method,
    challenges,
    startedAt: cleanStr(raw.startedAt, 40) || null,
    completedAt: cleanStr(raw.completedAt, 40) || null,
    durationMs: Number.isFinite(Number(raw.durationMs)) ? Math.max(0, Math.round(Number(raw.durationMs))) : 0,
    lightingAvg: Number.isFinite(Number(raw.lightingAvg)) ? Math.max(0, Math.min(255, Math.round(Number(raw.lightingAvg)))) : null,
    faceDetectorUsed: Boolean(raw.faceDetectorUsed),
  });
}

function parseDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const match = dataUrl.match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const rawMime = match[1].toLowerCase().trim();
  const mime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
  if (!ALLOWED_MIME.has(mime)) return { error: `Unsupported file format (${rawMime}). Use JPG, PNG, WebP, or PDF.` };
  const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (!buffer.length) return { error: "Uploaded file is empty." };
  if (buffer.length > MAX_DOC_BYTES) return { error: "Each KYC document must be under 8MB." };
  if (!hasValidMagicBytes(mime, buffer)) return { error: `Uploaded file content does not match declared ${mime} format.` };
  return { mime, buffer };
}

router.get("/status", async (req, res) => {
  try {
    const userId = req.user.id;
    const latest = await queryOne(
      `SELECT id, status, full_legal_name, date_of_birth, nationality, country_of_residence,
              residential_address, city, postal_code, occupation, source_of_funds,
              document_type, document_number_last4, document_issuing_country, document_expiry_date,
              tax_id_type, tax_id_last4, liveness_confirmed, review_note, reviewed_at, created_at
       FROM kyc_submissions
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [userId]
    );
    const docs = latest
      ? await queryAll(
          `SELECT id, doc_role, original_filename, mime_type, byte_size, captured_via, created_at
           FROM kyc_documents
           WHERE submission_id = ?
           ORDER BY id ASC`,
          [latest.id]
        )
      : [];

    res.json({
      kycStatus: req.user.kyc_status || (req.user.kyc_id_status === "verified" && req.user.kyc_addr_status === "verified" ? "verified" : "unverified"),
      kycIdStatus: req.user.kyc_id_status || "pending",
      kycAddrStatus: req.user.kyc_addr_status || "pending",
      kycSubmittedAt: req.user.kyc_submitted_at || null,
      kycReviewedAt: req.user.kyc_reviewed_at || null,
      kycRejectionReason: req.user.kyc_rejection_reason || null,
      submission: latest
        ? {
            id: latest.id,
            status: latest.status,
            fullLegalName: latest.full_legal_name,
            dateOfBirth: latest.date_of_birth,
            nationality: latest.nationality,
            countryOfResidence: latest.country_of_residence,
            residentialAddress: latest.residential_address,
            city: latest.city,
            postalCode: latest.postal_code,
            occupation: latest.occupation,
            sourceOfFunds: latest.source_of_funds,
            documentType: latest.document_type,
            documentNumberLast4: latest.document_number_last4,
            documentIssuingCountry: latest.document_issuing_country,
            documentExpiryDate: latest.document_expiry_date,
            taxIdType: latest.tax_id_type,
            taxIdLast4: latest.tax_id_last4,
            livenessConfirmed: Boolean(latest.liveness_confirmed),
            reviewNote: latest.review_note,
            reviewedAt: latest.reviewed_at,
            createdAt: latest.created_at,
            documents: docs.map(d => ({
              id: d.id,
              role: d.doc_role,
              filename: d.original_filename,
              mimeType: d.mime_type,
              byteSize: d.byte_size,
              capturedVia: d.captured_via,
              createdAt: d.created_at,
            })),
          }
        : null,
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.post("/submit", async (req, res) => {
  try {
    const userId = req.user.id;
    const rate = await checkAndRecord("kyc_submit", `user:${userId}`, { max: 5, windowMinutes: 60 });
    if (!rate.allowed) {
      return res.status(429).json({ error: "Too many KYC submissions. Please wait before trying again." });
    }

    if (req.user.kyc_status === "verified") {
      return res.status(409).json({ error: "Your account is already KYC verified." });
    }

    const fullLegalName = cleanStr(req.body?.fullLegalName, 120);
    const dateOfBirth = cleanStr(req.body?.dateOfBirth, 20);
    const nationality = cleanStr(req.body?.nationality, 80);
    const countryOfResidence = cleanStr(req.body?.countryOfResidence, 80);
    const residentialAddress = cleanStr(req.body?.residentialAddress, 200);
    const city = cleanStr(req.body?.city, 80);
    const postalCode = cleanStr(req.body?.postalCode, 30);
    const occupation = cleanStr(req.body?.occupation, 80);
    const sourceOfFunds = cleanStr(req.body?.sourceOfFunds, 80);
    const documentType = String(req.body?.documentType || "").trim().toLowerCase();
    const documentNumber = cleanStr(req.body?.documentNumber, 64);
    const documentIssuingCountry = cleanStr(req.body?.documentIssuingCountry || countryOfResidence, 80);
    const documentExpiryDate = cleanStr(req.body?.documentExpiryDate, 20);
    const rawTaxId = cleanStr(req.body?.taxId, 40);
    const providedTaxType = cleanStr(req.body?.taxIdType, 40);
    const livenessConfirmed = Boolean(req.body?.livenessConfirmed);
    const livenessMetadataJson = sanitizeLivenessMetadata(req.body?.livenessMetadata);
    const rawDocs = Array.isArray(req.body?.documents) ? req.body.documents : [];

    if (!fullLegalName || !dateOfBirth || !nationality || !countryOfResidence || !residentialAddress || !city || !postalCode) {
      return res.status(400).json({ error: "Please complete all required personal and residential address fields." });
    }

    const dobMs = new Date(dateOfBirth).getTime();
    if (!Number.isFinite(dobMs)) return res.status(400).json({ error: "Please enter a valid date of birth." });
    const ageYears = (Date.now() - dobMs) / (1000 * 60 * 60 * 24 * 365.25);
    if (ageYears < 18) return res.status(400).json({ error: "You must be at least 18 years old to verify KYC." });

    if (!VALID_DOC_TYPES.has(documentType)) {
      return res.status(400).json({ error: "Select a valid document type (Driver's License, Voter's Card, International Passport, National ID, or SSN Card)." });
    }
    if (!documentNumber || documentNumber.length < 4) {
      return res.status(400).json({ error: "Enter a valid government document number." });
    }

    const usResident = isUnitedStates(countryOfResidence) || isUnitedStates(nationality) || documentType === "ssn_card";
    const cleanedTaxDigits = rawTaxId.replace(/[\s-]/g, "");
    let taxIdType = providedTaxType || (usResident ? "SSN" : "National / Tax ID");
    if (usResident) {
      taxIdType = "SSN";
      if (!/^\d{9}$/.test(cleanedTaxDigits)) {
        return res.status(400).json({ error: "A valid 9-digit Social Security Number (SSN) is required for US verification." });
      }
    } else if (!cleanedTaxDigits || cleanedTaxDigits.length < 4) {
      return res.status(400).json({ error: "Please enter your National ID, NIN, or Tax Identification Number." });
    }

    const parsedDocs = [];
    let livenessProofEnc = null;
    const rolesSeen = new Set();
    for (const item of rawDocs) {
      const role = String(item?.role || "").trim().toLowerCase();
      if (!VALID_DOC_ROLES.has(role)) {
        return res.status(400).json({ error: `Invalid document role: ${role || "unknown"}` });
      }
      if (rolesSeen.has(role)) {
        return res.status(400).json({ error: `Duplicate document role provided: ${role}` });
      }
      const parsed = parseDataUrl(item?.dataUrl);
      if (!parsed || parsed.error) {
        return res.status(400).json({ error: parsed?.error || `Invalid file for ${role}` });
      }
      if ((role === "selfie" || role === "liveness_proof") && !parsed.mime.startsWith("image/")) {
        return res.status(400).json({ error: "Live selfie verification must be an image file." });
      }
      rolesSeen.add(role);
      const encryptedData = encryptBuffer(parsed.buffer);
      if (role === "liveness_proof") {
        // Stored on kyc_submissions directly to remain compatible with legacy CHECK constraints on kyc_documents.
        livenessProofEnc = encryptedData;
        continue;
      }
      const ext = parsed.mime === "application/pdf" ? "pdf" : parsed.mime.split("/")[1] || "jpg";
      const safeName = cleanStr(item?.filename || `${role}.${ext}`, 100).replace(/[^a-zA-Z0-9._-]/g, "_");
      const capturedVia = item?.capturedVia === "camera" ? "camera" : "upload";
      const sha256Hash = crypto.createHash("sha256").update(parsed.buffer).digest("hex");
      parsedDocs.push({
        role,
        originalFilename: safeName,
        mimeType: parsed.mime,
        byteSize: parsed.buffer.length,
        sha256Hash,
        encryptedData,
        capturedVia,
      });
    }

    if (!rolesSeen.has("id_front")) {
      return res.status(400).json({ error: "Front photo of your government ID is required." });
    }
    const needsBack = documentType === "drivers_license" || documentType === "voters_card" || documentType === "national_id";
    if (needsBack && !rolesSeen.has("id_back")) {
      return res.status(400).json({ error: `Back photo of your ${DOC_LABELS[documentType] || "ID"} is required.` });
    }
    if (!rolesSeen.has("selfie")) {
      return res.status(400).json({ error: "A live selfie photo is required for biometric verification." });
    }
    if (!rolesSeen.has("address_proof")) {
      return res.status(400).json({ error: "Proof of residential address (utility bill or bank statement) is required." });
    }

    const docLast4 = documentNumber.slice(-4);
    const taxLast4 = cleanedTaxDigits.slice(-4);
    const docEnc = encryptText(documentNumber);
    const taxEnc = encryptText(cleanedTaxDigits);
    const docLabel = DOC_LABELS[documentType] || documentType;

    const outcome = await withTransaction(async tx => {
      const freshUser = await tx.queryOne("SELECT kyc_status FROM users WHERE id = ?", [userId]);
      if (freshUser?.kyc_status === "verified") {
        const err = new Error("Your account is already KYC verified.");
        err.status = 409;
        throw err;
      }
      // Mark any older pending KYC admin requests as superseded so the admin queue stays clean
      await tx.execute(
        "UPDATE admin_requests SET status = 'rejected', admin_note = 'Superseded by newer KYC submission', reviewed_at = datetime('now') WHERE user_id = ? AND type = 'kyc' AND status = 'pending'",
        [userId]
      );
      await tx.execute(
        "UPDATE kyc_submissions SET status = 'rejected', review_note = 'Superseded by newer submission', updated_at = datetime('now') WHERE user_id = ? AND status = 'pending_review'",
        [userId]
      );

      const reqInsert = await tx.execute(
        `INSERT INTO admin_requests (user_id, user_email, user_name, type, title, details, payload)
         VALUES (?, ?, ?, 'kyc', ?, ?, ?)`,
        [
          userId,
          req.user.email,
          req.user.name,
          `KYC Verification — ${fullLegalName}`,
          `${docLabel} (${countryOfResidence}) · ${parsedDocs.length} encrypted doc(s)`,
          JSON.stringify({
            documentType,
            documentLabel: docLabel,
            countryOfResidence,
            taxIdType,
            documentCount: parsedDocs.length,
          }),
        ]
      );
      const adminRequestId = reqInsert.lastInsertRowid;

      const subInsert = await tx.execute(
        `INSERT INTO kyc_submissions
           (user_id, status, full_legal_name, date_of_birth, nationality, country_of_residence,
            residential_address, city, postal_code, occupation, source_of_funds,
            document_type, document_number_enc, document_number_last4, document_issuing_country, document_expiry_date,
            tax_id_type, tax_id_enc, tax_id_last4, liveness_confirmed, liveness_metadata, liveness_proof_enc, admin_request_id)
         VALUES (?, 'pending_review', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          fullLegalName,
          dateOfBirth,
          nationality,
          countryOfResidence,
          residentialAddress,
          city,
          postalCode,
          occupation || null,
          sourceOfFunds || null,
          documentType,
          docEnc,
          docLast4,
          documentIssuingCountry,
          documentExpiryDate || null,
          taxIdType,
          taxEnc,
          taxLast4,
          livenessConfirmed ? 1 : 0,
          livenessMetadataJson,
          livenessProofEnc,
          adminRequestId,
        ]
      );
      const submissionId = subInsert.lastInsertRowid;

      await tx.execute(
        "UPDATE admin_requests SET kyc_submission_id = ?, payload = ? WHERE id = ?",
        [
          submissionId,
          JSON.stringify({
            submissionId,
            documentType,
            documentLabel: docLabel,
            countryOfResidence,
            taxIdType,
            documentCount: parsedDocs.length,
          }),
          adminRequestId,
        ]
      );

      for (const doc of parsedDocs) {
        await tx.execute(
          `INSERT INTO kyc_documents
             (submission_id, user_id, doc_role, original_filename, mime_type, byte_size, sha256_hash, encrypted_data, captured_via)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            submissionId,
            userId,
            doc.role,
            doc.originalFilename,
            doc.mimeType,
            doc.byteSize,
            doc.sha256Hash,
            doc.encryptedData,
            doc.capturedVia,
          ]
        );
      }

      await tx.execute(
        `UPDATE users
         SET kyc_status = 'pending_review',
             kyc_id_status = 'review',
             kyc_addr_status = 'review',
             kyc_submitted_at = datetime('now'),
             kyc_rejection_reason = NULL,
             date_of_birth = COALESCE(date_of_birth, ?),
             country = COALESCE(country, ?),
             updated_at = datetime('now')
         WHERE id = ?`,
        [dateOfBirth, countryOfResidence, userId]
      );

      return { submissionId, adminRequestId };
    });

    await logSecurityEvent("KYC_SUBMITTED", {
      userId,
      ip: req.ip,
      metadata: { submissionId: outcome.submissionId, documentType, docCount: parsedDocs.length },
    });
    try {
      await notifyAdmins({
        type: "kyc_submission",
        title: "New KYC Verification",
        body: `${fullLegalName} submitted ${docLabel} and selfie verification for admin review.`,
        url: "/",
      });
    } catch (pushErr) {
      console.error("KYC admin push failed:", pushErr.message);
    }

    res.status(202).json({
      message: "KYC documents encrypted and sent to compliance review.",
      kycStatus: "pending_review",
      submissionId: outcome.submissionId,
      requestId: outcome.adminRequestId,
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

module.exports = router;
