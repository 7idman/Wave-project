/**
 * services/depositMethods.js
 * Wave supports strictly TWO deposit channels:
 *   1) Card deposit (PCI-safe intake routed to Admin Console)
 *   2) Crypto deposit (BTC, ETH, USDT TRC-20/ERC-20, USDC ERC-20/Solana, SOL)
 *
 * Crypto wallet addresses resolve from DB `platform_settings` first,
 * falling back to environment variables so admins can configure or rotate
 * deposit addresses directly inside the Admin Console without redeploying.
 */

const QRCode = require("qrcode");
const { queryAll } = require("../db");

const CRYPTO_CHANNELS = [
  {
    key: "BTC",
    symbol: "BTC",
    name: "Bitcoin",
    network: "Bitcoin",
    envKeys: ["DEPOSIT_WALLET_BTC"],
  },
  {
    key: "ETH",
    symbol: "ETH",
    name: "Ethereum",
    network: "ERC-20",
    envKeys: ["DEPOSIT_WALLET_ETH"],
  },
  {
    key: "USDT_TRC20",
    symbol: "USDT",
    name: "Tether",
    network: "TRC-20",
    envKeys: ["DEPOSIT_WALLET_USDT_TRC20", "DEPOSIT_WALLET_USDT"],
  },
  {
    key: "USDT_ERC20",
    symbol: "USDT",
    name: "Tether",
    network: "ERC-20",
    envKeys: ["DEPOSIT_WALLET_USDT_ERC20", "DEPOSIT_WALLET_USDT"],
  },
  {
    key: "USDC_ERC20",
    symbol: "USDC",
    name: "USD Coin",
    network: "ERC-20",
    envKeys: ["DEPOSIT_WALLET_USDC_ERC20", "DEPOSIT_WALLET_USDC"],
  },
  {
    key: "USDC_SOL",
    symbol: "USDC",
    name: "USD Coin",
    network: "Solana",
    envKeys: ["DEPOSIT_WALLET_USDC_SOL", "DEPOSIT_WALLET_USDC"],
  },
  {
    key: "SOL",
    symbol: "SOL",
    name: "Solana",
    network: "Solana",
    envKeys: ["DEPOSIT_WALLET_SOL"],
  },
];

async function readSettingsMap() {
  try {
    const rows = await queryAll("SELECT key, value FROM platform_settings WHERE key LIKE 'deposit_wallet_%'");
    const map = {};
    for (const row of rows) map[row.key] = String(row.value || "").trim();
    return map;
  } catch {
    return {};
  }
}

function resolveWalletAddress(channel, settingsMap) {
  const dbVal = settingsMap[`deposit_wallet_${channel.key.toLowerCase()}`];
  if (dbVal) return { address: dbVal, source: "admin" };
  for (const envKey of channel.envKeys) {
    const v = String(process.env[envKey] || "").trim();
    if (v) return { address: v, source: "env" };
  }
  return { address: "", source: "unset" };
}

async function getAllCryptoWalletConfigs() {
  const settingsMap = await readSettingsMap();
  return CRYPTO_CHANNELS.map(ch => {
    const resolved = resolveWalletAddress(ch, settingsMap);
    return {
      key: ch.key,
      symbol: ch.symbol,
      name: ch.name,
      network: ch.network,
      address: resolved.address,
      source: resolved.source,
    };
  });
}

async function getDepositMethods() {
  const configs = await getAllCryptoWalletConfigs();
  const configuredCoins = [];

  for (const ch of configs) {
    if (!ch.address) continue;
    let qrDataUrl = "";
    try {
      qrDataUrl = await QRCode.toDataURL(ch.address, {
        width: 220,
        margin: 1,
        color: { dark: "#000000", light: "#ffffff" },
      });
    } catch {
      qrDataUrl = "";
    }
    configuredCoins.push({
      key: ch.key,
      symbol: ch.symbol,
      name: ch.name,
      network: ch.network,
      address: ch.address,
      qrDataUrl,
    });
  }

  return {
    card: {
      enabled: true,
      supportedBrands: ["Visa", "Mastercard", "Amex", "Discover"],
      minAmount: 100,
    },
    crypto: {
      enabled: true,
      coins: configuredCoins,
      supportedChannels: CRYPTO_CHANNELS.map(c => ({
        key: c.key,
        symbol: c.symbol,
        name: c.name,
        network: c.network,
      })),
    },
  };
}

const VALID_METHODS = ["card", "crypto"];

module.exports = {
  CRYPTO_CHANNELS,
  getAllCryptoWalletConfigs,
  getDepositMethods,
  VALID_METHODS,
};
