/**
 * services/depositMethods.js
 * Wave supports strictly TWO deposit channels:
 *   1) Card deposit (PCI-safe intake routed to Admin Console)
 *   2) Crypto deposit (40 coins/networks + rotating 40-address pool)
 *
 * Crypto wallet addresses resolve from DB `platform_settings` first,
 * falling back to environment variables so admins can configure or rotate
 * deposit addresses directly inside the Admin Console without redeploying.
 */

const QRCode = require("qrcode");
const { queryAll, queryOne, execute, withTransaction } = require("../db");

const MAX_POOL_SLOTS = 40;
const POOL_SETTING_KEY = "deposit_address_pool";
const CURSOR_SETTING_KEY = "deposit_cycle_index";

const CRYPTO_CHANNELS = [
  { key: "BTC", symbol: "BTC", name: "Bitcoin", network: "Bitcoin", envKeys: ["DEPOSIT_WALLET_BTC"] },
  { key: "ETH", symbol: "ETH", name: "Ethereum", network: "ERC-20", envKeys: ["DEPOSIT_WALLET_ETH"] },
  { key: "USDT_TRC20", symbol: "USDT", name: "Tether", network: "TRC-20", envKeys: ["DEPOSIT_WALLET_USDT_TRC20", "DEPOSIT_WALLET_USDT"] },
  { key: "USDT_ERC20", symbol: "USDT", name: "Tether", network: "ERC-20", envKeys: ["DEPOSIT_WALLET_USDT_ERC20", "DEPOSIT_WALLET_USDT"] },
  { key: "USDC_ERC20", symbol: "USDC", name: "USD Coin", network: "ERC-20", envKeys: ["DEPOSIT_WALLET_USDC_ERC20", "DEPOSIT_WALLET_USDC"] },
  { key: "USDC_SOL", symbol: "USDC", name: "USD Coin", network: "Solana", envKeys: ["DEPOSIT_WALLET_USDC_SOL", "DEPOSIT_WALLET_USDC"] },
  { key: "SOL", symbol: "SOL", name: "Solana", network: "Solana", envKeys: ["DEPOSIT_WALLET_SOL"] },
  { key: "USDT_BEP20", symbol: "USDT", name: "Tether", network: "BEP-20", envKeys: ["DEPOSIT_WALLET_USDT_BEP20", "DEPOSIT_WALLET_USDT"] },
  { key: "USDT_SOL", symbol: "USDT", name: "Tether", nameAlt: "Tether USD", network: "Solana", envKeys: ["DEPOSIT_WALLET_USDT_SOL", "DEPOSIT_WALLET_USDT"] },
  { key: "USDT_POLYGON", symbol: "USDT", name: "Tether", network: "Polygon", envKeys: ["DEPOSIT_WALLET_USDT_POLYGON", "DEPOSIT_WALLET_USDT"] },
  { key: "USDT_ARB", symbol: "USDT", name: "Tether", network: "Arbitrum", envKeys: ["DEPOSIT_WALLET_USDT_ARB", "DEPOSIT_WALLET_USDT"] },
  { key: "USDC_BASE", symbol: "USDC", name: "USD Coin", network: "Base", envKeys: ["DEPOSIT_WALLET_USDC_BASE", "DEPOSIT_WALLET_USDC"] },
  { key: "USDC_ARB", symbol: "USDC", name: "USD Coin", network: "Arbitrum", envKeys: ["DEPOSIT_WALLET_USDC_ARB", "DEPOSIT_WALLET_USDC"] },
  { key: "USDC_POLYGON", symbol: "USDC", name: "USD Coin", network: "Polygon", envKeys: ["DEPOSIT_WALLET_USDC_POLYGON", "DEPOSIT_WALLET_USDC"] },
  { key: "BNB_BSC", symbol: "BNB", name: "BNB", network: "BEP-20 (BSC)", envKeys: ["DEPOSIT_WALLET_BNB_BSC", "DEPOSIT_WALLET_BNB"] },
  { key: "XRP", symbol: "XRP", name: "XRP", network: "XRP Ledger", envKeys: ["DEPOSIT_WALLET_XRP"] },
  { key: "ADA", symbol: "ADA", name: "Cardano", network: "Cardano", envKeys: ["DEPOSIT_WALLET_ADA"] },
  { key: "DOGE", symbol: "DOGE", name: "Dogecoin", network: "Dogecoin", envKeys: ["DEPOSIT_WALLET_DOGE"] },
  { key: "TRX", symbol: "TRX", name: "TRON", network: "TRC-20", envKeys: ["DEPOSIT_WALLET_TRX"] },
  { key: "TON", symbol: "TON", name: "Toncoin", network: "TON", envKeys: ["DEPOSIT_WALLET_TON"] },
  { key: "LTC", symbol: "LTC", name: "Litecoin", network: "Litecoin", envKeys: ["DEPOSIT_WALLET_LTC"] },
  { key: "AVAX_C", symbol: "AVAX", name: "Avalanche", network: "C-Chain", envKeys: ["DEPOSIT_WALLET_AVAX_C", "DEPOSIT_WALLET_AVAX"] },
  { key: "DOT", symbol: "DOT", name: "Polkadot", network: "Polkadot", envKeys: ["DEPOSIT_WALLET_DOT"] },
  { key: "LINK_ERC20", symbol: "LINK", name: "Chainlink", network: "ERC-20", envKeys: ["DEPOSIT_WALLET_LINK_ERC20", "DEPOSIT_WALLET_LINK"] },
  { key: "POL", symbol: "POL", name: "Polygon", network: "Polygon", envKeys: ["DEPOSIT_WALLET_POL", "DEPOSIT_WALLET_MATIC"] },
  { key: "SUI", symbol: "SUI", name: "Sui", network: "Sui", envKeys: ["DEPOSIT_WALLET_SUI"] },
  { key: "APT", symbol: "APT", name: "Aptos", network: "Aptos", envKeys: ["DEPOSIT_WALLET_APT"] },
  { key: "NEAR", symbol: "NEAR", name: "NEAR Protocol", network: "NEAR", envKeys: ["DEPOSIT_WALLET_NEAR"] },
  { key: "ATOM", symbol: "ATOM", name: "Cosmos", network: "Cosmos Hub", envKeys: ["DEPOSIT_WALLET_ATOM"] },
  { key: "XLM", symbol: "XLM", name: "Stellar", network: "Stellar", envKeys: ["DEPOSIT_WALLET_XLM"] },
  { key: "ALGO", symbol: "ALGO", name: "Algorand", network: "Algorand", envKeys: ["DEPOSIT_WALLET_ALGO"] },
  { key: "BCH", symbol: "BCH", name: "Bitcoin Cash", network: "Bitcoin Cash", envKeys: ["DEPOSIT_WALLET_BCH"] },
  { key: "ETC", symbol: "ETC", name: "Ethereum Classic", network: "Ethereum Classic", envKeys: ["DEPOSIT_WALLET_ETC"] },
  { key: "UNI_ERC20", symbol: "UNI", name: "Uniswap", network: "ERC-20", envKeys: ["DEPOSIT_WALLET_UNI_ERC20", "DEPOSIT_WALLET_UNI"] },
  { key: "AAVE_ERC20", symbol: "AAVE", name: "Aave", network: "ERC-20", envKeys: ["DEPOSIT_WALLET_AAVE_ERC20", "DEPOSIT_WALLET_AAVE"] },
  { key: "SHIB_ERC20", symbol: "SHIB", name: "Shiba Inu", network: "ERC-20", envKeys: ["DEPOSIT_WALLET_SHIB_ERC20", "DEPOSIT_WALLET_SHIB"] },
  { key: "PEPE_ERC20", symbol: "PEPE", name: "Pepe", network: "ERC-20", envKeys: ["DEPOSIT_WALLET_PEPE_ERC20", "DEPOSIT_WALLET_PEPE"] },
  { key: "DAI_ERC20", symbol: "DAI", name: "Dai", network: "ERC-20", envKeys: ["DEPOSIT_WALLET_DAI_ERC20", "DEPOSIT_WALLET_DAI"] },
  { key: "FIL", symbol: "FIL", name: "Filecoin", network: "Filecoin", envKeys: ["DEPOSIT_WALLET_FIL"] },
  { key: "ICP", symbol: "ICP", name: "Internet Computer", network: "Internet Computer", envKeys: ["DEPOSIT_WALLET_ICP"] },
].map(({ key, symbol, name, network, envKeys }) => ({ key, symbol, name, network, envKeys }));

const CHANNEL_BY_KEY = new Map(CRYPTO_CHANNELS.map(ch => [ch.key, ch]));

function parseAddressList(raw) {
  if (!raw) return [];
  const parts = Array.isArray(raw) ? raw : String(raw).split(/[\r\n,]+/);
  const out = [];
  const seen = new Set();
  for (const part of parts) {
    const trimmed = String(part || "").trim().slice(0, 200);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= MAX_POOL_SLOTS) break;
  }
  return out;
}

function normalizePoolEntries(items) {
  if (!Array.isArray(items)) return [];
  const normalized = [];
  for (const item of items) {
    if (!item) continue;
    const rawAddress = typeof item === "string" ? item : item.address;
    const address = String(rawAddress || "").trim().slice(0, 200);
    if (!address) continue;
    const rawKey = typeof item === "object" && item.coinKey
      ? String(item.coinKey).trim().toUpperCase().replace(/-/g, "_")
      : "";
    const coinKey = CHANNEL_BY_KEY.has(rawKey) ? rawKey : undefined;
    const label = typeof item === "object" && item.label
      ? String(item.label).trim().slice(0, 80)
      : undefined;
    normalized.push({
      index: normalized.length,
      address,
      ...(coinKey ? { coinKey } : {}),
      ...(label ? { label } : {}),
    });
    if (normalized.length >= MAX_POOL_SLOTS) break;
  }
  return normalized;
}

async function readSettingsMap() {
  try {
    const rows = await queryAll(
      "SELECT key, value FROM platform_settings WHERE key LIKE 'deposit_wallet_%' OR key IN (?, ?)",
      [POOL_SETTING_KEY, CURSOR_SETTING_KEY]
    );
    const map = {};
    for (const row of rows) map[row.key] = String(row.value || "").trim();
    return map;
  } catch {
    return {};
  }
}

function resolveWalletAddress(channel, settingsMap) {
  const dbVal = settingsMap[`deposit_wallet_${channel.key.toLowerCase()}`];
  if (dbVal) {
    const addresses = parseAddressList(dbVal);
    return { address: addresses[0] || "", addresses, source: "admin" };
  }
  for (const envKey of channel.envKeys) {
    const v = String(process.env[envKey] || "").trim();
    if (v) {
      const addresses = parseAddressList(v);
      return { address: addresses[0] || "", addresses, source: "env" };
    }
  }
  return { address: "", addresses: [], source: "unset" };
}

function parsePoolFromSettingsMap(settingsMap) {
  const raw = settingsMap[POOL_SETTING_KEY];
  if (!raw) return [];
  try {
    return normalizePoolEntries(JSON.parse(raw));
  } catch {
    return [];
  }
}

function parseCursorFromSettingsMap(settingsMap) {
  const parsed = Number.parseInt(settingsMap[CURSOR_SETTING_KEY] || "0", 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

async function getPoolAddresses() {
  const settingsMap = await readSettingsMap();
  return parsePoolFromSettingsMap(settingsMap);
}

async function getCycleCursor() {
  const settingsMap = await readSettingsMap();
  return parseCursorFromSettingsMap(settingsMap);
}

async function advanceCycleCursor() {
  return withTransaction(async tx => {
    const row = await tx.queryOne("SELECT value FROM platform_settings WHERE key = ?", [CURSOR_SETTING_KEY]);
    const current = row ? Number.parseInt(row.value, 10) : 0;
    const safeCurrent = Number.isFinite(current) && current >= 0 ? current : 0;
    const next = safeCurrent + 1;
    await tx.execute(
      `INSERT INTO platform_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
      [CURSOR_SETTING_KEY, String(next)]
    );
    return next;
  });
}

async function getAllCryptoWalletConfigs(settingsMapArg = null) {
  const settingsMap = settingsMapArg || await readSettingsMap();
  return CRYPTO_CHANNELS.map(ch => {
    const resolved = resolveWalletAddress(ch, settingsMap);
    return {
      key: ch.key,
      symbol: ch.symbol,
      name: ch.name,
      network: ch.network,
      address: resolved.address,
      addresses: resolved.addresses,
      source: resolved.source,
    };
  });
}

async function buildQrDataUrl(address) {
  try {
    return await QRCode.toDataURL(address, {
      width: 220,
      margin: 1,
      color: { dark: "#000000", light: "#ffffff" },
    });
  } catch {
    return "";
  }
}

async function resolveCursorForRequest({ userId, rotate, settingsMap }) {
  if (rotate) return advanceCycleCursor();
  if (userId) {
    try {
      const latest = await queryOne(
        "SELECT slot_index FROM crypto_deposit_assignments WHERE user_id = ? ORDER BY id DESC LIMIT 1",
        [userId]
      );
      if (latest && Number.isFinite(Number(latest.slot_index))) {
        return Math.max(0, Number(latest.slot_index));
      }
    } catch {
      // Fallback to shared cursor if assignments table isn't ready yet.
    }
  }
  return parseCursorFromSettingsMap(settingsMap);
}

async function getDepositMethods({ userId = null, rotate = false, coinKey = null } = {}) {
  const settingsMap = await readSettingsMap();
  const configs = await getAllCryptoWalletConfigs(settingsMap);
  const poolAddresses = parsePoolFromSettingsMap(settingsMap);
  const cursor = await resolveCursorForRequest({ userId, rotate, settingsMap });

  const resolvedEntries = [];
  const explicitConfigs = configs.filter(c => c.addresses.length > 0);

  if (explicitConfigs.length > 0) {
    for (const ch of explicitConfigs) {
      const addrIdx = cursor % ch.addresses.length;
      resolvedEntries.push({
        key: ch.key,
        symbol: ch.symbol,
        name: ch.name,
        network: ch.network,
        address: ch.addresses[addrIdx],
      });
    }
  } else if (poolAddresses.length > 0) {
    // Admin populated only the rotating pool without per-channel mappings:
    // map keyed pool entries to their channels, and unkeyed raw slots cleanly
    // across CRYPTO_CHANNELS by index with cursor rotation.
    const keyedGroups = new Map();
    const unkeyed = [];
    for (const entry of poolAddresses) {
      if (entry.coinKey && CHANNEL_BY_KEY.has(entry.coinKey)) {
        if (!keyedGroups.has(entry.coinKey)) keyedGroups.set(entry.coinKey, []);
        keyedGroups.get(entry.coinKey).push(entry);
      } else {
        unkeyed.push(entry);
      }
    }

    const usedKeys = new Set();
    for (const ch of CRYPTO_CHANNELS) {
      const group = keyedGroups.get(ch.key);
      if (!group || group.length === 0) continue;
      usedKeys.add(ch.key);
      const selected = group[cursor % group.length];
      resolvedEntries.push({
        key: ch.key,
        symbol: ch.symbol,
        name: ch.name,
        network: ch.network,
        address: selected.address,
      });
    }

    if (unkeyed.length > 0) {
      // Raw unkeyed pool-only mode rotates the pool cursor across slots as tested;
      // use keyed format (e.g. BTC: addr, SOL: addr) to keep rotations strictly per-chain.
      const availableChannels = CRYPTO_CHANNELS.filter(ch => !usedKeys.has(ch.key));
      const slotCount = Math.min(unkeyed.length, availableChannels.length);
      for (let i = 0; i < slotCount; i += 1) {
        const ch = availableChannels[i];
        const selected = unkeyed[(i + cursor) % unkeyed.length];
        resolvedEntries.push({
          key: ch.key,
          symbol: ch.symbol,
          name: ch.name,
          network: ch.network,
          address: selected.address,
        });
      }
    }
  }

  const configuredCoins = await Promise.all(
    resolvedEntries.map(async entry => ({
      ...entry,
      qrDataUrl: await buildQrDataUrl(entry.address),
    }))
  );

  const activeSlotIndex = poolAddresses.length > 0 ? cursor % poolAddresses.length : 0;
  const activePoolEntry = poolAddresses.length > 0
    ? { ...poolAddresses[activeSlotIndex], slotIndex: activeSlotIndex }
    : null;

  if (rotate && userId && configuredCoins.length > 0) {
    const displayed = (coinKey && configuredCoins.find(c => c.key === coinKey)) || configuredCoins[0];
    if (displayed?.address) {
      await execute(
        "INSERT INTO crypto_deposit_assignments (user_id, channel_key, address, slot_index) VALUES (?, ?, ?, ?)",
        [userId, displayed.key, displayed.address, cursor]
      );
    }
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
      poolCount: poolAddresses.length,
      activeSlotIndex,
      activePoolEntry,
      cycleCursor: cursor,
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
  CHANNEL_BY_KEY,
  MAX_POOL_SLOTS,
  POOL_SETTING_KEY,
  CURSOR_SETTING_KEY,
  parseAddressList,
  normalizePoolEntries,
  getPoolAddresses,
  getCycleCursor,
  advanceCycleCursor,
  getAllCryptoWalletConfigs,
  getDepositMethods,
  VALID_METHODS,
};
