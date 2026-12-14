/**
 * services/supportAi.js
 * First-tier AI Customer Support specialist powered by Google Gemini (`@google/genai`)
 * using the current Interactions API (`gemini-4-hydrogen`) with structured JSON output,
 * plus an intelligent deterministic fallback when `GEMINI_API_KEY` is not configured.
 *
 * Always greets and resolves standard inquiries first, and decides cleanly when to
 * route/escalate to a human customer support agent (which triggers Admin Dashboard
 * alerts + Web Push notifications to admin devices).
 */

let _aiClient = null;

function getGeminiClient() {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  if (!apiKey) return null;
  if (!_aiClient) {
    const { GoogleGenAI } = require("@google/genai");
    _aiClient = new GoogleGenAI({ apiKey });
  }
  return _aiClient;
}

const SYSTEM_INSTRUCTION = `You are Wave Concierge AI, the first-tier customer support specialist for Wave ("Wave Invest"), a privacy-focused, high-security multi-asset platform for cryptocurrency and U.S. equities.

Key platform policies you MUST represent accurately:
1. New Account Balance & KYC: All new accounts start at $0.00. Mandatory KYC verification (Driver's License, International Passport, Voter's Card, or National ID + SSN for US residents / Tax or National ID for non-US residents + live selfie + proof of address) is required before ANY deposit, trade, transfer, or withdrawal. Users can browse the workspace and complete KYC after signing up.
2. Deposits: Only two deposit methods are supported — Card deposit (full card & billing intake reviewed by compliance/admin) and Crypto transfer (BTC, ETH ERC-20, USDT TRC-20/ERC-20, USDC ERC-20/Solana, SOL). Minimum deposit is $100.
3. Withdrawals: Every withdrawal requires SMS + Email OTP confirmation AND enters a mandatory 24-hour security hold before admin release.
4. Security & Privacy: Supports Email/Password + Turnstile + TOTP 2FA + backup codes, Google OAuth, and Telegram Login (with mandatory phone verification). Balances have a privacy stealth toggle, and KYC documents are AES-256-GCM encrypted.

Escalation rules — set "shouldEscalate": true ONLY when appropriate:
- The user explicitly asks to speak with a human, live agent, support specialist, manager, or admin.
- The user reports a specific account issue requiring manual review (e.g., stuck/missing deposit, rejected or pending KYC review dispute, account ban/restriction appeal, unauthorized activity / suspected account compromise, withdrawal delay past 24 hours, billing/card error).
- The user has asked follow-up questions across 3+ messages without resolution or expresses strong frustration.
Otherwise answer clearly, concisely, and helpfully with "shouldEscalate": false.

Respond strictly with valid JSON matching the schema:
{
  "reply": string,
  "shouldEscalate": boolean,
  "escalationReason": string,
  "category": "kyc" | "deposit" | "withdrawal" | "security" | "telegram" | "general"
}`;

function deterministicFallbackReply({ message, history = [], userContext = {} }) {
  const lower = String(message || "").toLowerCase();
  const userTurns = history.filter(m => m.sender_type === "user").length;

  const asksHuman = /\b(human|agent|representative|person|real person|live support|live chat|admin|manager|escalate|speak to someone|talk to someone|operator)\b/i.test(lower);
  const urgentAccountIssue = /\b(hacked|compromised|unauthorized|stolen|fraud|banned|suspended|locked out|missing deposit|stuck deposit|charged twice|wrong amount|appeal)\b/i.test(lower);

  if (asksHuman || urgentAccountIssue || userTurns >= 4) {
    const reason = asksHuman
      ? "Customer requested a live human support agent."
      : urgentAccountIssue
        ? "Account security or transaction issue requires manual specialist review."
        : "Extended conversation escalated for personalized specialist review.";
    return {
      reply: "I'm routing your conversation directly to a Wave Customer Support Specialist right now and alerting our on-duty admin team. A human agent will review your message and respond right in this chat.",
      shouldEscalate: true,
      escalationReason: reason,
      category: urgentAccountIssue ? "security" : "general",
      provider: "fallback",
    };
  }

  if (/\b(kyc|verify|verification|passport|driver|voter|ssn|selfie|id card|document)\b/i.test(lower)) {
    const kycNote = userContext?.kycStatus
      ? ` Your current KYC status is "${userContext.kycStatus}".`
      : "";
    return {
      reply: `KYC verification is mandatory before making any deposit, trade, or withdrawal.${kycNote} Open Verification in your workspace to submit a Driver's License, International Passport, Voter's Card, or National ID, along with your SSN (US) or National/Tax ID, proof of address, and a quick live selfie. If you need help with a pending review, let me know and I can connect you to an agent.`,
      shouldEscalate: false,
      escalationReason: "",
      category: "kyc",
      provider: "fallback",
    };
  }

  if (/\b(withdraw|withdrawal|24h|24 hour|hold|payout|cash out)\b/i.test(lower)) {
    return {
      reply: "Withdrawals are protected by SMS + Email confirmation codes followed by a mandatory 24-hour security hold before admin release. You can track the exact release countdown in your Deposits & Withdrawals ledger. Would you like me to connect you with a support specialist about a specific withdrawal?",
      shouldEscalate: false,
      escalationReason: "",
      category: "withdrawal",
      provider: "fallback",
    };
  }

  if (/\b(deposit|card|crypto|btc|eth|usdt|usdc|sol|trc20|erc20|wallet|fund)\b/i.test(lower)) {
    return {
      reply: "Wave supports two deposit methods once KYC is verified (minimum $100): Card deposits (sleek encrypted billing intake) and Crypto transfers (BTC, ETH, USDT TRC-20/ERC-20, USDC ERC-20/Solana, and SOL) with QR codes and TX hash submission. Tell me if you have a question about either option or need an admin to check a transfer.",
      shouldEscalate: false,
      escalationReason: "",
      category: "deposit",
      provider: "fallback",
    };
  }

  if (/\b(telegram|phone|sms|login|sign in|sign up|signup|register|2fa|otp)\b/i.test(lower)) {
    return {
      reply: "You can sign up or sign in with Email + Password, Google, or Telegram. For security, every new account must verify a mobile phone number via SMS or Voice OTP—even when signing in with Telegram—and new accounts always start at $0.00 until you pass KYC and fund your wallet.",
      shouldEscalate: false,
      escalationReason: "",
      category: "telegram",
      provider: "fallback",
    };
  }

  return {
    reply: "Welcome to Wave Support. I can help with mandatory KYC verification, Card or Crypto deposits, 24-hour withdrawal holds, Telegram sign-in, and account security. What can I assist you with today? (If you need a live specialist at any point, just ask to speak with an agent.)",
    shouldEscalate: false,
    escalationReason: "",
    category: "general",
    provider: "fallback",
  };
}

async function generateSupportReply({ message, history = [], userContext = {} }) {
  const client = getGeminiClient();
  if (!client) {
    return deterministicFallbackReply({ message, history, userContext });
  }

  try {
    const transcript = history
      .slice(-10)
      .map((m) => `${m.sender_type.toUpperCase()}: ${m.body}`)
      .join("\n");

    const prompt = [
      `Customer context: ${JSON.stringify({
        authenticated: Boolean(userContext?.userId),
        name: userContext?.name || "Guest",
        kycStatus: userContext?.kycStatus || "unknown",
        phoneVerified: Boolean(userContext?.phoneVerified),
      })}`,
      transcript ? `Recent conversation:\n${transcript}` : "",
      `Latest user message: ${message}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const response = await client.interactions.create({
      model: "gemini-4-hydrogen",
      input: prompt,
      system_instruction: SYSTEM_INSTRUCTION,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            reply: { type: "string" },
            shouldEscalate: { type: "boolean" },
            escalationReason: { type: "string" },
            category: {
              type: "string",
              enum: ["kyc", "deposit", "withdrawal", "security", "telegram", "general"],
            },
          },
          required: ["reply", "shouldEscalate", "escalationReason", "category"],
        },
      },
    });

    const rawText = response?.output_text || "";
    const parsed = JSON.parse(rawText);
    if (typeof parsed?.reply === "string" && parsed.reply.trim()) {
      return {
        reply: parsed.reply.trim(),
        shouldEscalate: Boolean(parsed.shouldEscalate),
        escalationReason: String(parsed.escalationReason || "").trim().slice(0, 240),
        category: parsed.category || "general",
        provider: "gemini",
      };
    }
  } catch (err) {
    console.warn("Gemini support AI fallback triggered:", err.message);
  }

  return deterministicFallbackReply({ message, history, userContext });
}

module.exports = { generateSupportReply };
