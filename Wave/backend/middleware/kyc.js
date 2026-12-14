/**
 * middleware/kyc.js
 * Mandatory KYC verification gate — blocks all transactional routes
 * (deposits, withdrawals, trades, transfers, strategy subscriptions, auto-invest)
 * until an admin has approved the user's KYC submission.
 */

function isUserKycVerified(user) {
  if (!user) return false;
  if (user.kyc_status === "verified") return true;
  return user.kyc_id_status === "verified" && user.kyc_addr_status === "verified";
}

function requireKycVerified(req, res, next) {
  if (isUserKycVerified(req.user)) return next();
  return res.status(403).json({
    error: "Mandatory KYC verification is required before making any transaction. Complete identity verification in your workspace to unlock deposits, trading, and withdrawals.",
    code: "KYC_REQUIRED",
    kycStatus: req.user?.kyc_status || "unverified",
  });
}

module.exports = { isUserKycVerified, requireKycVerified };
