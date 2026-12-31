/**
 * services/autoStrategyEngine.js
 * Automated live-price Signal Copier strategy engine.
 *
 * Uses only real positive quotes from `price_cache`, executes atomic balance
 * and holding updates on each strategy's own portfolio inside a DB
 * transaction, records real `strategy_trades` rows, and mirrors every trade
 * proportionally into opted-in copier portfolios via `strategyMirroring.js`.
 */

const { queryAll, queryOne, withTransaction } = require("../db");
const {
  enqueueStrategyMirrorJobs,
  processStrategyMirrorJobsForTrade,
} = require("./strategyMirroring");
const { runWithSchedulerLease } = require("./schedulerLease");
const { dollarsFromCents, roundMoneyToCents } = require("../utils/money");
const shutdownSignal = require("../lib/shutdownSignal");

const PROFILE_CONFIG = {
  momentum: { buyFraction: 0.12, sellFraction: 0.35, targetPositions: 4, minTradeCents: 100 },
  balanced: { buyFraction: 0.08, sellFraction: 0.30, targetPositions: 5, minTradeCents: 100 },
  swing: { buyFraction: 0.10, sellFraction: 0.45, targetPositions: 4, minTradeCents: 100 },
  defensive: { buyFraction: 0.05, sellFraction: 0.25, targetPositions: 4, minTradeCents: 100 },
};

const VALID_PROFILES = Object.keys(PROFILE_CONFIG);

function normalizeProfile(profile) {
  const key = String(profile || "balanced").trim().toLowerCase();
  return PROFILE_CONFIG[key] ? key : "balanced";
}

function parseUtcMs(raw) {
  if (!raw) return null;
  const normalized = String(raw).trim().replace(" ", "T");
  const withZone = normalized.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(normalized)
    ? normalized
    : `${normalized}Z`;
  const ms = new Date(withZone).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function filterEligiblePrices(priceRows, assetFocus) {
  const positive = priceRows.filter(row => {
    const p = Number(row?.price);
    return row?.symbol && Number.isFinite(p) && p > 0;
  });
  const focus = String(assetFocus || "").toLowerCase();
  const wantsCrypto = focus.includes("crypto");
  const wantsStocks = focus.includes("equit") || focus.includes("stock");
  const isMulti = focus.includes("multi") || (wantsCrypto && wantsStocks);

  if (wantsCrypto && !isMulti) {
    return positive.filter(r => String(r.asset_type || "crypto").toLowerCase() !== "stock");
  }
  if (wantsStocks && !isMulti) {
    return positive.filter(r => String(r.asset_type || "crypto").toLowerCase() === "stock");
  }
  return positive;
}

function floorQtyTo8Decimals(rawQty) {
  return Math.floor(Math.max(0, rawQty) * 1e8) / 1e8;
}

function pickBuyCandidate(eligiblePrices, holdingsBySymbol, profileKey) {
  const ranked = [...eligiblePrices].map(row => {
    const holding = holdingsBySymbol.get(row.symbol);
    const heldValue = holding ? Number(holding.amount) * Number(row.price) : 0;
    const change = Number.isFinite(Number(row.change_24h)) ? Number(row.change_24h) : 0;
    return { row, heldValue, change };
  });

  if (profileKey === "momentum") {
    ranked.sort((a, b) => {
      const aUnheld = a.heldValue <= 0 ? 1 : 0;
      const bUnheld = b.heldValue <= 0 ? 1 : 0;
      if (aUnheld !== bUnheld) return bUnheld - aUnheld;
      return b.change - a.change;
    });
  } else if (profileKey === "defensive") {
    ranked.sort((a, b) => {
      const aUnheld = a.heldValue <= 0 ? 1 : 0;
      const bUnheld = b.heldValue <= 0 ? 1 : 0;
      if (aUnheld !== bUnheld) return bUnheld - aUnheld;
      return Math.abs(a.change) - Math.abs(b.change);
    });
  } else if (profileKey === "swing") {
    ranked.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  } else {
    ranked.sort((a, b) => {
      if (Math.abs(a.heldValue - b.heldValue) > 1e-6) return a.heldValue - b.heldValue;
      return b.change - a.change;
    });
  }
  return ranked[0]?.row || null;
}

function pickSellCandidate(sellableHoldings, profileKey) {
  const ranked = [...sellableHoldings];
  if (profileKey === "momentum") {
    ranked.sort((a, b) => a.change - b.change); // trim weakest mover first
  } else if (profileKey === "swing") {
    ranked.sort((a, b) => b.change - a.change); // lock in largest gainer first
  } else {
    ranked.sort((a, b) => b.valueCents - a.valueCents); // rebalance largest weight first
  }
  return ranked[0] || null;
}

async function resolveActorAdminId(tx, explicitAdminId) {
  if (explicitAdminId != null) {
    const row = await tx.queryOne("SELECT id FROM users WHERE id = ?", [explicitAdminId]);
    if (row) return row.id;
  }
  const owner = await tx.queryOne("SELECT id FROM users WHERE role = 'owner' ORDER BY id ASC LIMIT 1");
  if (owner) return owner.id;
  const admin = await tx.queryOne("SELECT id FROM users WHERE role IN ('admin','owner') ORDER BY id ASC LIMIT 1");
  if (admin) return admin.id;
  const anyUser = await tx.queryOne("SELECT id FROM users ORDER BY id ASC LIMIT 1");
  return anyUser?.id ?? null;
}

async function executeAutoTradeForStrategy(strategyId, options = {}) {
  const id = Number(strategyId);
  if (!Number.isInteger(id) || id <= 0) {
    return { skipped: true, reason: "invalid_strategy_id", error: "Invalid strategy id" };
  }

  const outcome = await withTransaction(async tx => {
    const strategy = await tx.queryOne(
      `SELECT id, name, status, portfolio_id, asset_focus, auto_trade_profile
       FROM strategies WHERE id = ?`,
      [id]
    );
    if (!strategy) return { notFound: true, skipped: true, reason: "strategy_not_found", error: "Strategy not found" };
    if (strategy.status !== "active" && !options.allowInactive) {
      return { skipped: true, reason: "strategy_inactive", error: "Strategy is not active" };
    }
    if (!strategy.portfolio_id) {
      return { skipped: true, reason: "missing_portfolio", error: "Strategy portfolio is missing" };
    }

    const portfolio = await tx.queryOne(
      "SELECT id, cash_balance_cents FROM portfolios WHERE id = ?",
      [strategy.portfolio_id]
    );
    if (!portfolio) {
      return { skipped: true, reason: "missing_portfolio", error: "Strategy portfolio is missing" };
    }

    const actorAdminId = await resolveActorAdminId(tx, options.adminId);
    if (actorAdminId == null) {
      return { skipped: true, reason: "no_actor_user", error: "No user account exists to attribute automated strategy trade" };
    }

    const priceRows = await tx.queryAll(
      "SELECT symbol, price, change_24h, asset_type FROM price_cache WHERE price > 0"
    );
    const eligiblePrices = filterEligiblePrices(priceRows, strategy.asset_focus);
    if (!eligiblePrices.length) {
      return {
        skipped: true,
        reason: "no_live_prices",
        error: `No live-priced symbols available for ${strategy.asset_focus || "this strategy"}`,
      };
    }

    const eligibleMap = new Map(eligiblePrices.map(r => [r.symbol, r]));
    const fullPriceMap = new Map(priceRows.map(r => [r.symbol, Number(r.price)]));
    const holdingRows = await tx.queryAll(
      "SELECT symbol, amount FROM portfolio_holdings WHERE portfolio_id = ? AND amount > 0",
      [portfolio.id]
    );
    const holdingsBySymbol = new Map(holdingRows.map(h => [h.symbol, h]));

    let holdingsValueCents = 0;
    const sellableHoldings = [];
    for (const h of holdingRows) {
      const price = fullPriceMap.get(h.symbol);
      if (!price || price <= 0) continue;
      const valCents = roundMoneyToCents(Number(h.amount) * price);
      holdingsValueCents += valCents;
      const eligible = eligibleMap.get(h.symbol);
      if (eligible && valCents >= 100) {
        sellableHoldings.push({
          symbol: h.symbol,
          amount: Number(h.amount),
          price: Number(eligible.price),
          change: Number.isFinite(Number(eligible.change_24h)) ? Number(eligible.change_24h) : 0,
          valueCents: valCents,
        });
      }
    }

    const cashCents = Number(portfolio.cash_balance_cents || 0);
    const totalEquityCents = cashCents + holdingsValueCents;
    if (totalEquityCents <= 0) {
      return {
        skipped: true,
        reason: "unfunded_strategy",
        error: "Fund the strategy account before running automated trades",
      };
    }

    const profileKey = normalizeProfile(strategy.auto_trade_profile);
    const cfg = PROFILE_CONFIG[profileKey];
    const targetBuyCents = Math.min(
      cashCents,
      Math.max(cfg.minTradeCents, Math.round(totalEquityCents * cfg.buyFraction))
    );
    const canBuy = cashCents >= cfg.minTradeCents && targetBuyCents >= cfg.minTradeCents;

    const lastTrade = await tx.queryOne(
      "SELECT side FROM strategy_trades WHERE strategy_id = ? ORDER BY id DESC LIMIT 1",
      [strategy.id]
    );
    const cashRatio = cashCents / totalEquityCents;
    const shouldSell = sellableHoldings.length > 0 && (
      !canBuy
      || cashRatio < 0.20
      || sellableHoldings.length >= cfg.targetPositions
      || (lastTrade?.side === "buy" && sellableHoldings.length >= 2)
    );

    let side;
    let symbol;
    let price;
    let tradeQty;
    let subtotalCents;

    if (shouldSell) {
      const candidate = pickSellCandidate(sellableHoldings, profileKey);
      side = "sell";
      symbol = candidate.symbol;
      price = candidate.price;
      let rawQty = floorQtyTo8Decimals(candidate.amount * cfg.sellFraction);
      const remainingValCents = roundMoneyToCents((candidate.amount - rawQty) * price);
      if (rawQty <= 0 || remainingValCents < 100) {
        rawQty = candidate.amount;
      }
      tradeQty = Math.min(candidate.amount, rawQty);
      subtotalCents = roundMoneyToCents(tradeQty * price);
      if (tradeQty <= 0 || subtotalCents <= 0) {
        return { skipped: true, reason: "trade_rounds_to_zero", error: "Calculated sell size rounded to zero" };
      }

      const deduct = await tx.execute(
        "UPDATE portfolio_holdings SET amount = amount - ?, updated_at = datetime('now') WHERE portfolio_id = ? AND symbol = ? AND amount >= ?",
        [tradeQty, portfolio.id, symbol, tradeQty]
      );
      if (deduct.rowsAffected === 0) {
        return { skipped: true, reason: "insufficient_holdings", error: "Strategy account holdings changed before sell execution" };
      }
      await tx.execute(
        "UPDATE portfolios SET cash_balance_cents = cash_balance_cents + ?, updated_at = datetime('now') WHERE id = ?",
        [subtotalCents, portfolio.id]
      );
    } else {
      if (!canBuy) {
        return {
          skipped: true,
          reason: "insufficient_cash",
          error: "Strategy account has insufficient cash for another trade",
        };
      }
      const candidate = pickBuyCandidate(eligiblePrices, holdingsBySymbol, profileKey);
      side = "buy";
      symbol = candidate.symbol;
      price = Number(candidate.price);
      tradeQty = floorQtyTo8Decimals(dollarsFromCents(targetBuyCents) / price);
      subtotalCents = roundMoneyToCents(tradeQty * price);
      while (tradeQty > 0 && subtotalCents > cashCents) {
        tradeQty = floorQtyTo8Decimals(tradeQty - 1e-8);
        subtotalCents = roundMoneyToCents(tradeQty * price);
      }
      if (tradeQty <= 0 || subtotalCents <= 0) {
        return { skipped: true, reason: "trade_rounds_to_zero", error: "Calculated buy size rounded to zero" };
      }

      const deduct = await tx.execute(
        "UPDATE portfolios SET cash_balance_cents = cash_balance_cents - ?, updated_at = datetime('now') WHERE id = ? AND cash_balance_cents >= ?",
        [subtotalCents, portfolio.id, subtotalCents]
      );
      if (deduct.rowsAffected === 0) {
        return { skipped: true, reason: "insufficient_cash", error: "Strategy account has insufficient cash for this trade" };
      }
      await tx.execute(
        `INSERT INTO portfolio_holdings (portfolio_id, symbol, amount, updated_at)
         VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(portfolio_id, symbol) DO UPDATE
         SET amount = amount + excluded.amount, updated_at = excluded.updated_at`,
        [portfolio.id, symbol, tradeQty]
      );
    }

    const proportion = subtotalCents / totalEquityCents;
    const inserted = await tx.execute(
      `INSERT INTO strategy_trades (strategy_id, symbol, side, amount, price, admin_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [strategy.id, symbol, side, tradeQty, price, actorAdminId]
    );
    await tx.execute(
      "UPDATE strategies SET last_auto_trade_at = datetime('now') WHERE id = ?",
      [strategy.id]
    );
    const queued = await enqueueStrategyMirrorJobs(tx, {
      strategyId: strategy.id,
      tradeId: inserted.lastInsertRowid,
      proportion,
    });

    return {
      skipped: false,
      strategyId: strategy.id,
      strategyName: strategy.name,
      tradeId: inserted.lastInsertRowid,
      symbol,
      side,
      amount: tradeQty,
      price,
      subtotalUsd: dollarsFromCents(subtotalCents),
      proportion: Number(proportion.toFixed(6)),
      queued,
    };
  });

  if (outcome.skipped) return outcome;

  let mirrorResults = [];
  let recoveryScheduled = false;
  try {
    mirrorResults = await processStrategyMirrorJobsForTrade(outcome.tradeId);
  } catch (err) {
    recoveryScheduled = true;
    console.error(`Auto strategy mirror processing failed for trade ${outcome.tradeId}:`, err.message);
  }

  return {
    ...outcome,
    mirrored: mirrorResults.filter(r => r.status === "completed").length,
    skippedMirrors: mirrorResults.filter(r => r.status === "skipped").length,
    recoveryScheduled,
    mirrorResults,
  };
}

let timerHandle = null;
let inFlightTick = null;
let scheduledRun = null;

async function tickAutoStrategies({ force = false } = {}) {
  if (process.env.NODE_ENV === "test" && !force) return [];
  if (shutdownSignal.signal.aborted && !force) return [];
  if (inFlightTick) return inFlightTick;

  inFlightTick = (async () => {
    const strategies = await queryAll(
      `SELECT id, name, auto_interval_minutes, last_auto_trade_at
       FROM strategies
       WHERE status = 'active' AND auto_trade_enabled = 1
       ORDER BY id ASC`
    );
    const nowMs = Date.now();
    const results = [];
    for (const s of strategies) {
      if (shutdownSignal.signal.aborted && !force) break;
      const intervalMin = Math.max(1, Number(s.auto_interval_minutes) || 15);
      const lastMs = parseUtcMs(s.last_auto_trade_at);
      if (lastMs != null && nowMs - lastMs < intervalMin * 60 * 1000) continue;

      try {
        results.push(await executeAutoTradeForStrategy(s.id));
      } catch (err) {
        console.error(`Auto strategy tick failed for strategy ${s.id}:`, err.message);
        results.push({ strategyId: s.id, skipped: true, reason: "error", error: err.message });
      }
    }
    return results;
  })();

  try {
    return await inFlightTick;
  } finally {
    inFlightTick = null;
  }
}

function startAutoStrategyEngine({ intervalMs = 60 * 1000, force = false } = {}) {
  if (process.env.AUTO_STRATEGY_ENABLED === "false") return null;
  if (process.env.NODE_ENV === "test" && !force) return null;
  if (timerHandle) clearInterval(timerHandle);

  const run = () => {
    if (shutdownSignal.signal.aborted) return Promise.resolve(null);
    if (scheduledRun) return scheduledRun;
    scheduledRun = runWithSchedulerLease(
      "auto-strategy-engine",
      intervalMs,
      () => tickAutoStrategies({ force })
    ).finally(() => { scheduledRun = null; });
    return scheduledRun;
  };

  run().catch(err => console.error("Auto strategy engine tick failed:", err.message));
  timerHandle = setInterval(() => {
    run().catch(err => console.error("Auto strategy engine tick failed:", err.message));
  }, intervalMs);
  timerHandle.unref?.();
  return timerHandle;
}

async function stopAutoStrategyEngine() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
  while (scheduledRun || inFlightTick) {
    await Promise.allSettled([scheduledRun, inFlightTick].filter(Boolean));
  }
}

module.exports = {
  startAutoStrategyEngine,
  stopAutoStrategyEngine,
  tickAutoStrategies,
  executeAutoTradeForStrategy,
  VALID_PROFILES,
};
