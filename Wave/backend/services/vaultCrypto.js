/**
 * services/vaultCrypto.js
 * AES-256-GCM authenticated encryption at rest for KYC documents, SSN/Tax IDs,
 * and government document numbers, plus keyed HMAC-SHA256 blind indexing.
 */

const crypto = require("crypto");

function resolveMasterKey() {
  const explicit = (process.env.KYC_ENCRYPTION_KEY || "").trim();
  const baseSecret = explicit || process.env.JWT_SECRET || "wave_dev_vault_secret_change_in_prod";
  return crypto
    .createHmac("sha256", baseSecret)
    .update("wave-kyc-vault-key-v1")
    .digest();
}

function resolveFingerprintKey() {
  const baseSecret = (process.env.KYC_ENCRYPTION_KEY || process.env.JWT_SECRET || "wave_dev_vault_secret_change_in_prod").trim();
  return crypto
    .createHmac("sha256", baseSecret)
    .update("wave-card-fingerprint-v1")
    .digest();
}

function encryptBuffer(buffer) {
  const key = resolveMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

function decryptBuffer(encoded) {
  if (!encoded || typeof encoded !== "string") return Buffer.alloc(0);
  const parts = encoded.split(":");
  if (parts.length !== 3) throw new Error("Malformed encrypted vault payload");
  const [ivB64, tagB64, dataB64] = parts;
  const key = resolveMasterKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
}

function encryptText(value) {
  if (value === null || value === undefined || value === "") return null;
  return encryptBuffer(Buffer.from(String(value), "utf8"));
}

function decryptText(encoded) {
  if (!encoded) return null;
  return decryptBuffer(encoded).toString("utf8");
}

function hmacFingerprint(value) {
  return crypto
    .createHmac("sha256", resolveFingerprintKey())
    .update(String(value || ""))
    .digest("hex");
}

module.exports = {
  encryptBuffer,
  decryptBuffer,
  encryptText,
  decryptText,
  hmacFingerprint,
};
