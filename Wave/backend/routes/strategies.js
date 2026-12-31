/**
 * routes/strategies.js
 * GET   /api/strategies                      — list active strategies with DB-derived metrics
 * GET   /api/strategies/my                   — subscriber's copier portfolios & mirror settings
 * PATCH /api/strategies/copiers/:portfolioId — update pause/ratio/SL/TP mirror settings
 * POST  /api/strategies/:id/subscribe        — connect to a strategy (real money, real portfolio)
 */

const router = require("express").Router();
const crypto = require("crypto");
const { queryOne, queryAll, execute, withTransaction } = require("../db");
const { valuePortfolios } = require("../services/portfolioValuation");
const { dollarsFromCents } = require("../utils/money");
const { requireKycVerified } = require("../middleware/kyc");

function generateReferenceId() {
  return "TRF-" + crypto.randomBytes(6).toString("hex").toUpperCase();
}

function toIsoTimestamp(raw) {
  if (!raw) return new Date().toISOString();
  const normalized = String(raw).trim().replace(" ", "T");
  const withZone = normalized.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(normalized)
    ? normalized
    : `${normalized}Z`;
  const parsed = new Date(withZone);
  return Number.isNaN(parsed.getTime()) ? String(raw) : parsed.toISOString();
}

function computeStrategyMetrics(tradesAsc, priceMap) {
  const validTrades = tradesAsc.filter(t => {
    const qty = Number(t.amount || 0);
    const price = Number(t.price || 0);
    return Number.isFinite(qty) && qty > 0 && Number.isFinite(price) && price > 0;
  });

  if (!validTrades.length) {
    return { winRate: 0, roi30d: 0, maxDrawdownPct: 0, equityCurve: [] };
  }

  // First pass computes max simultaneous invested cost basis strictly from
  // recorded strategy_trades so the indexed equity curve has a stable, honest base.
  const basisPos = new Map();
  let currentCostBasis = 0;
  let maxCostBasis = 0;
  for (const t of validTrades) {
    const qty = Number(t.amount);
    const price = Number(t.price);
    const bp = basisPos.get(t.symbol) || { qty: 0, cost: 0 };
    if (t.side === "buy") {
      bp.qty += qty;
      bp.cost += qty * price;
      currentCostBasis += qty * price;
      if (currentCostBasis > maxCostBasis) maxCostBasis = currentCostBasis;
      basisPos.set(t.symbol, bp);
    } else if (t.side === "sell" && bp.qty > 0) {
      const avgEntry = bp.cost / bp.qty;
      const closedQty = Math.min(qty, bp.qty);
      const removedCost = closedQty * avgEntry;
      bp.qty -= closedQty;
      bp.cost = Math.max(0, bp.cost - removedCost);
      currentCostBasis = Math.max(0, currentCostBasis - removedCost);
      basisPos.set(t.symbol, bp);
    }
  }
  const referenceCapital = maxCostBasis > 0 ? maxCostBasis : 1;

  const positions = new Map();
  const lastPrices = new Map();
  let evaluatedOutcomes = 0;
  let wins = 0;
  let peakEquity = 0;
  let realizedEquity = 0;
  let maxDrawdownPct = 0;
  const rawCurve = [];

  const symbolsWithSells = new Set(validTrades.filter(t => t.side === "sell").map(t => t.symbol));
  const thirtyDaysCutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
  let recentInvested = 0;
  let recentRealizedOrMarked = 0;
  const recentHoldings = new Map();

  for (const t of validTrades) {
    const qty = Number(t.amount);
    const price = Number(t.price);
    const currentPrice = Number(priceMap[t.symbol] ?? price);
    lastPrices.set(t.symbol, price);

    const pos = positions.get(t.symbol) || { qty: 0, cost: 0 };
    const tradeMs = Date.parse(String(t.created_at || "").replace(" ", "T") + "Z");
    const isWithin30d = Number.isFinite(tradeMs) && tradeMs >= thirtyDaysCutoffMs;

    if (t.side === "buy") {
      pos.qty += qty;
      pos.cost += qty * price;
      positions.set(t.symbol, pos);
      if (isWithin30d) {
        recentInvested += qty * price;
        recentHoldings.set(t.symbol, (recentHoldings.get(t.symbol) || 0) + qty);
      }
    } else if (t.side === "sell") {
      if (pos.qty > 0) {
        const avgEntry = pos.cost / pos.qty;
        const closedQty = Math.min(qty, pos.qty);
        const pnl = (price - avgEntry) * closedQty;
        realizedEquity += pnl;
        if (realizedEquity > peakEquity) peakEquity = realizedEquity;
        if (peakEquity > 0) {
          const dd = ((peakEquity - realizedEquity) / peakEquity) * 100;
          if (dd > maxDrawdownPct) maxDrawdownPct = dd;
        }
        evaluatedOutcomes += 1;
        if (price > avgEntry) wins += 1;
        pos.qty -= closedQty;
        pos.cost = Math.max(0, pos.cost - closedQty * avgEntry);
        positions.set(t.symbol, pos);
      }
      if (isWithin30d) {
        recentRealizedOrMarked += qty * price;
        const prevRecent = recentHoldings.get(t.symbol) || 0;
        recentHoldings.set(t.symbol, Math.max(0, prevRecent - qty));
      }
    }

    // Track unrealized buy mark-to-market when no sells occurred yet for that leg
    if (t.side === "buy" && currentPrice !== price && !symbolsWithSells.has(t.symbol)) {
      evaluatedOutcomes += 1;
      if (currentPrice > price) wins += 1;
    }

    let unrealizedAtTrade = 0;
    for (const [sym, p] of positions.entries()) {
      if (p.qty > 0) {
        const mark = lastPrices.get(sym) ?? p.cost / p.qty;
        unrealizedAtTrade += p.qty * mark - p.cost;
      }
    }
    const netPnlAtTrade = realizedEquity + unrealizedAtTrade;
    const indexVal = Number((100 + (netPnlAtTrade / referenceCapital) * 100).toFixed(2));
    rawCurve.push({ t: toIsoTimestamp(t.created_at), v: indexVal });
  }

  let currentUnrealized = 0;
  let hasOpenPositions = false;
  for (const [sym, p] of positions.entries()) {
    if (p.qty > 0) {
      hasOpenPositions = true;
      const liveMark = Number(priceMap[sym] || 0);
      const mark = liveMark > 0 ? liveMark : (lastPrices.get(sym) ?? p.cost / p.qty);
      currentUnrealized += p.qty * mark - p.cost;
    }
  }
  if (hasOpenPositions) {
    const liveIndexVal = Number((100 + ((realizedEquity + currentUnrealized) / referenceCapital) * 100).toFixed(2));
    const lastPoint = rawCurve[rawCurve.length - 1];
    if (!lastPoint || Math.abs(liveIndexVal - lastPoint.v) >= 0.01) {
      rawCurve.push({ t: new Date().toISOString(), v: liveIndexVal });
    }
  }

  let equityCurve = rawCurve;
  if (rawCurve.length > 60) {
    const step = (rawCurve.length - 1) / 59;
    equityCurve = Array.from({ length: 60 }, (_, idx) => rawCurve[Math.round(idx * step)]);
  }

  for (const [sym, remQty] of recentHoldings.entries()) {
    if (remQty > 0) {
      const mark = Number(priceMap[sym] || 0);
      recentRealizedOrMarked += remQty * mark;
    }
  }

  const winRate = evaluatedOutcomes > 0 ? Number(((wins / evaluatedOutcomes) * 100).toFixed(1)) : 0;
  const roi30d = recentInvested > 0
    ? Number((((recentRealizedOrMarked - recentInvested) / recentInvested) * 100).toFixed(2))
    : 0;

  return { winRate, roi30d, maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)), equityCurve };
}

router.get("/", async (req, res) => {
  try {
    const userId = req.user?.id || null;
    const strategies = await queryAll(
      "SELECT id, name, description, fee, status, risk_level, asset_focus, avatar_url, trader_handle, auto_trade_enabled, auto_interval_minutes, last_auto_trade_at, auto_trade_profile FROM strategies WHERE status = 'active' ORDER BY id"
    );
    if (!strategies.length) return res.json({ strategies: [] });

    const strategyIds = strategies.map(s => s.id);
    const placeholders = strategyIds.map(() => "?").join(",");

    const [followerRows, holdingsRows, tradeRows, priceRows, socialFollowRows, likeRows, myFollows, myLikes] = await Promise.all([
      queryAll(
        `SELECT strategy_id,
                COUNT(*) AS follower_count,
                COALESCE(SUM(cash_balance_cents), 0) AS cash_cents
         FROM portfolios
         WHERE type = 'copier' AND strategy_id IN (${placeholders})
         GROUP BY strategy_id`,
        strategyIds
      ),
      queryAll(
        `SELECT p.strategy_id,
                COALESCE(SUM(ph.amount * COALESCE(pc.price, 0)), 0) AS holdings_usd
         FROM portfolios p
         JOIN portfolio_holdings ph ON ph.portfolio_id = p.id
         LEFT JOIN price_cache pc ON pc.symbol = ph.symbol
         WHERE p.type = 'copier' AND p.strategy_id IN (${placeholders}) AND ph.amount > 0
         GROUP BY p.strategy_id`,
        strategyIds
      ),
      queryAll(
        `SELECT id, strategy_id, symbol, side, amount, price, created_at
         FROM strategy_trades
         WHERE strategy_id IN (${placeholders})
         ORDER BY created_at ASC, id ASC`,
        strategyIds
      ),
      queryAll("SELECT symbol, price FROM price_cache"),
      queryAll(
        `SELECT strategy_id, COUNT(*) AS cnt FROM strategy_follows WHERE strategy_id IN (${placeholders}) GROUP BY strategy_id`,
        strategyIds
      ),
      queryAll(
        `SELECT strategy_id, COUNT(*) AS cnt FROM strategy_likes WHERE strategy_id IN (${placeholders}) GROUP BY strategy_id`,
        strategyIds
      ),
      userId
        ? queryAll(`SELECT strategy_id FROM strategy_follows WHERE user_id = ? AND strategy_id IN (${placeholders})`, [userId, ...strategyIds])
        : Promise.resolve([]),
      userId
        ? queryAll(`SELECT strategy_id FROM strategy_likes WHERE user_id = ? AND strategy_id IN (${placeholders})`, [userId, ...strategyIds])
        : Promise.resolve([]),
    ]);

    const priceMap = {};
    for (const p of priceRows) priceMap[p.symbol] = Number(p.price || 0);

    const followersByStrategy = new Map(followerRows.map(r => [r.strategy_id, r]));
    const holdingsByStrategy = new Map(holdingsRows.map(r => [r.strategy_id, Number(r.holdings_usd || 0)]));
    const socialByStrategy = new Map(socialFollowRows.map(r => [r.strategy_id, Number(r.cnt || 0)]));
    const likesByStrategy = new Map(likeRows.map(r => [r.strategy_id, Number(r.cnt || 0)]));
    const myFollowSet = new Set(myFollows.map(r => r.strategy_id));
    const myLikeSet = new Set(myLikes.map(r => r.strategy_id));
    const tradesByStrategy = new Map();
    for (const t of tradeRows) {
      if (!tradesByStrategy.has(t.strategy_id)) tradesByStrategy.set(t.strategy_id, []);
      tradesByStrategy.get(t.strategy_id).push(t);
    }

    const enriched = strategies.map(s => {
      const f = followersByStrategy.get(s.id);
      const copierCashUsd = dollarsFromCents(Number(f?.cash_cents || 0));
      const copierHoldingsUsd = holdingsByStrategy.get(s.id) || 0;
      const totalAumUsd = Number((copierCashUsd + copierHoldingsUsd).toFixed(2));

      const sTrades = tradesByStrategy.get(s.id) || [];
      const { winRate, roi30d, maxDrawdownPct, equityCurve } = computeStrategyMetrics(sTrades, priceMap);
      const recentTrades = sTrades.slice(-5).reverse().map(t => ({
        id: t.id,
        symbol: t.symbol,
        side: t.side,
        amount: t.amount,
        price: t.price,
        createdAt: t.created_at,
      }));

      return {
        id: s.id,
        name: s.name,
        description: s.description,
        fee: s.fee,
        status: s.status,
        riskLevel: s.risk_level || "Balanced",
        assetFocus: s.asset_focus || "Crypto & U.S. Equities",
        avatarUrl: s.avatar_url || null,
        traderHandle: s.trader_handle || null,
        autoTradeEnabled: Boolean(s.auto_trade_enabled),
        autoIntervalMinutes: Number(s.auto_interval_minutes || 15),
        lastAutoTradeAt: s.last_auto_trade_at || null,
        autoTradeProfile: s.auto_trade_profile || "balanced",
        followerCount: Number(f?.follower_count || 0),
        socialFollowerCount: socialByStrategy.get(s.id) || 0,
        likeCount: likesByStrategy.get(s.id) || 0,
        isFollowing: myFollowSet.has(s.id),
        isLiked: myLikeSet.has(s.id),
        tradeCount: sTrades.length,
        winRate,
        roi30d,
        maxDrawdownPct,
        totalAumUsd,
        equityCurve,
        recentTrades,
      };
    });

    res.json({ strategies: enriched });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/:id/follow", async (req, res) => {
  try {
    const strategyId = parseInt(req.params.id, 10);
    if (!Number.isInteger(strategyId) || strategyId <= 0) return res.status(400).json({ error: "Invalid strategy id" });
    const exists = await queryOne("SELECT id FROM strategies WHERE id = ?", [strategyId]);
    if (!exists) return res.status(404).json({ error: "Strategy not found" });

    const existing = await queryOne(
      "SELECT strategy_id FROM strategy_follows WHERE strategy_id = ? AND user_id = ?",
      [strategyId, req.user.id]
    );
    let following;
    if (existing) {
      await execute("DELETE FROM strategy_follows WHERE strategy_id = ? AND user_id = ?", [strategyId, req.user.id]);
      following = false;
    } else {
      await execute("INSERT INTO strategy_follows (strategy_id, user_id) VALUES (?, ?)", [strategyId, req.user.id]);
      following = true;
    }
    const countRow = await queryOne("SELECT COUNT(*) AS c FROM strategy_follows WHERE strategy_id = ?", [strategyId]);
    res.json({ following, socialFollowerCount: Number(countRow?.c || 0) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/:id/like", async (req, res) => {
  try {
    const strategyId = parseInt(req.params.id, 10);
    if (!Number.isInteger(strategyId) || strategyId <= 0) return res.status(400).json({ error: "Invalid strategy id" });
    const exists = await queryOne("SELECT id FROM strategies WHERE id = ?", [strategyId]);
    if (!exists) return res.status(404).json({ error: "Strategy not found" });

    const existing = await queryOne(
      "SELECT strategy_id FROM strategy_likes WHERE strategy_id = ? AND user_id = ?",
      [strategyId, req.user.id]
    );
    let liked;
    if (existing) {
      await execute("DELETE FROM strategy_likes WHERE strategy_id = ? AND user_id = ?", [strategyId, req.user.id]);
      liked = false;
    } else {
      await execute("INSERT INTO strategy_likes (strategy_id, user_id) VALUES (?, ?)", [strategyId, req.user.id]);
      liked = true;
    }
    const countRow = await queryOne("SELECT COUNT(*) AS c FROM strategy_likes WHERE strategy_id = ?", [strategyId]);
    res.json({ liked, likeCount: Number(countRow?.c || 0) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Everything the Signal Copier page needs: each portfolio the user has
// connected, its real current value/holdings, how much they've actually
// put in net of withdrawals, mirror preferences, and their real mirrored-trade history.
router.get("/my", async (req, res) => {
  try {
    const userId = req.user.id;
    const rows = await queryAll(
      `SELECT p.id AS portfolio_id, p.strategy_id, p.mirror_paused, p.mirror_ratio,
              p.stop_loss_pct, p.take_profit_pct,
              s.name AS strategy_name, s.fee, s.risk_level, s.asset_focus
       FROM portfolios p JOIN strategies s ON s.id = p.strategy_id
       WHERE p.user_id = ? AND p.type = 'copier'
       ORDER BY p.created_at DESC`,
      [userId]
    );

    if (!rows.length) return res.json({ portfolios: [] });

    const portfolioIds = rows.map(r => r.portfolio_id);
    const placeholders = portfolioIds.map(() => "?").join(",");
    const [valuesByPortfolio, contributedRows, tradeRows] = await Promise.all([
      valuePortfolios(portfolioIds),
      queryAll(
        `SELECT portfolio_id,
                COALESCE(SUM(
                  CASE
                    WHEN direction = 'to_portfolio' THEN amount_cents
                    WHEN direction = 'from_portfolio' THEN -amount_cents
                    ELSE 0
                  END
                ), 0) AS total
         FROM internal_transfers
         WHERE portfolio_id IN (${placeholders}) AND status = 'completed'
         GROUP BY portfolio_id`,
        portfolioIds
      ),
      queryAll(
        `SELECT portfolio_id, symbol, side, mirrored_amount, mirrored_price, created_at
         FROM (
           SELECT stm.portfolio_id, st.symbol, st.side, stm.mirrored_amount, stm.mirrored_price, stm.created_at,
                  ROW_NUMBER() OVER (PARTITION BY stm.portfolio_id ORDER BY stm.created_at DESC, stm.id DESC) AS rn
           FROM strategy_trade_mirrors stm
           JOIN strategy_trades st ON st.id = stm.strategy_trade_id
           WHERE stm.portfolio_id IN (${placeholders})
         )
         WHERE rn <= 50
         ORDER BY portfolio_id ASC, created_at DESC`,
        portfolioIds
      ),
    ]);

    const contributedByPortfolio = new Map(contributedRows.map(r => [Number(r.portfolio_id), Number(r.total || 0)]));
    const tradesByPortfolio = new Map();
    for (const t of tradeRows) {
      const pid = Number(t.portfolio_id);
      if (!tradesByPortfolio.has(pid)) tradesByPortfolio.set(pid, []);
      tradesByPortfolio.get(pid).push(t);
    }

    const portfolios = rows.map(row => {
      const pid = Number(row.portfolio_id);
      const value = valuesByPortfolio.get(pid) || { cashBalance: 0, holdingsValue: 0, totalValue: 0, holdings: [] };
      const contributed = dollarsFromCents(contributedByPortfolio.get(pid) || 0);
      const trades = tradesByPortfolio.get(pid) || [];
      return {
        portfolioId: row.portfolio_id,
        strategyId: row.strategy_id,
        strategyName: row.strategy_name,
        fee: row.fee,
        riskLevel: row.risk_level || "Balanced",
        assetFocus: row.asset_focus || "Crypto & U.S. Equities",
        mirrorPaused: Boolean(row.mirror_paused),
        mirrorRatio: Number(row.mirror_ratio ?? 1.0),
        stopLossPct: row.stop_loss_pct != null ? Number(row.stop_loss_pct) : null,
        takeProfitPct: row.take_profit_pct != null ? Number(row.take_profit_pct) : null,
        cashBalance: value.cashBalance,
        holdingsValue: value.holdingsValue,
        totalValue: value.totalValue,
        holdings: value.holdings,
        contributed,
        unrealizedPnl: value.totalValue - contributed,
        trades: trades.map(t => ({
          symbol: t.symbol,
          side: t.side,
          amount: t.mirrored_amount,
          price: t.mirrored_price,
          value: t.mirrored_amount * t.mirrored_price,
          createdAt: t.created_at,
        })),
      };
    });

    res.json({ portfolios });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    if (!/^\d+$/.test(String(req.params.id || ""))) {
      return res.status(400).json({ error: "Invalid strategy id" });
    }
    const strategyId = parseInt(req.params.id, 10);
    if (!Number.isInteger(strategyId) || strategyId <= 0) {
      return res.status(400).json({ error: "Invalid strategy id" });
    }

    const s = await queryOne(
      "SELECT id, name, description, fee, status, risk_level, asset_focus, avatar_url, trader_handle, auto_trade_enabled, auto_interval_minutes, last_auto_trade_at, auto_trade_profile FROM strategies WHERE id = ?",
      [strategyId]
    );
    if (!s) return res.status(404).json({ error: "Strategy not found" });

    const userId = req.user?.id || null;
    const [followerRow, holdingsRow, tradeRows, priceRows, socialRow, likeRow, myFollow, myLike] = await Promise.all([
      queryOne(
        `SELECT COUNT(*) AS follower_count,
                COALESCE(SUM(cash_balance_cents), 0) AS cash_cents
         FROM portfolios
         WHERE type = 'copier' AND strategy_id = ?`,
        [strategyId]
      ),
      queryOne(
        `SELECT COALESCE(SUM(ph.amount * COALESCE(pc.price, 0)), 0) AS holdings_usd
         FROM portfolios p
         JOIN portfolio_holdings ph ON ph.portfolio_id = p.id
         LEFT JOIN price_cache pc ON pc.symbol = ph.symbol
         WHERE p.type = 'copier' AND p.strategy_id = ? AND ph.amount > 0`,
        [strategyId]
      ),
      queryAll(
        `SELECT id, strategy_id, symbol, side, amount, price, created_at
         FROM strategy_trades
         WHERE strategy_id = ?
         ORDER BY created_at ASC, id ASC`,
        [strategyId]
      ),
      queryAll("SELECT symbol, price FROM price_cache"),
      queryOne("SELECT COUNT(*) AS cnt FROM strategy_follows WHERE strategy_id = ?", [strategyId]),
      queryOne("SELECT COUNT(*) AS cnt FROM strategy_likes WHERE strategy_id = ?", [strategyId]),
      userId
        ? queryOne("SELECT strategy_id FROM strategy_follows WHERE user_id = ? AND strategy_id = ?", [userId, strategyId])
        : Promise.resolve(null),
      userId
        ? queryOne("SELECT strategy_id FROM strategy_likes WHERE user_id = ? AND strategy_id = ?", [userId, strategyId])
        : Promise.resolve(null),
    ]);

    const priceMap = {};
    for (const p of priceRows) priceMap[p.symbol] = Number(p.price || 0);

    const copierCashUsd = dollarsFromCents(Number(followerRow?.cash_cents || 0));
    const copierHoldingsUsd = Number(holdingsRow?.holdings_usd || 0);
    const totalAumUsd = Number((copierCashUsd + copierHoldingsUsd).toFixed(2));
    const { winRate, roi30d, maxDrawdownPct, equityCurve } = computeStrategyMetrics(tradeRows, priceMap);
    const recentTrades = tradeRows.slice(-50).reverse().map(t => ({
      id: t.id,
      symbol: t.symbol,
      side: t.side,
      amount: t.amount,
      price: t.price,
      createdAt: t.created_at,
    }));

    res.json({
      id: s.id,
      name: s.name,
      description: s.description,
      fee: s.fee,
      status: s.status,
      riskLevel: s.risk_level || "Balanced",
      assetFocus: s.asset_focus || "Crypto & U.S. Equities",
      avatarUrl: s.avatar_url || null,
      traderHandle: s.trader_handle || null,
      autoTradeEnabled: Boolean(s.auto_trade_enabled),
      autoIntervalMinutes: Number(s.auto_interval_minutes || 15),
      lastAutoTradeAt: s.last_auto_trade_at || null,
      autoTradeProfile: s.auto_trade_profile || "balanced",
      followerCount: Number(followerRow?.follower_count || 0),
      socialFollowerCount: Number(socialRow?.cnt || 0),
      likeCount: Number(likeRow?.cnt || 0),
      isFollowing: Boolean(myFollow),
      isLiked: Boolean(myLike),
      tradeCount: tradeRows.length,
      winRate,
      roi30d,
      maxDrawdownPct,
      totalAumUsd,
      equityCurve,
      recentTrades,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/copiers/:portfolioId", async (req, res) => {
  try {
    const portfolioId = parseInt(req.params.portfolioId, 10);
    if (!Number.isInteger(portfolioId) || portfolioId <= 0) {
      return res.status(400).json({ error: "Invalid portfolioId" });
    }

    const portfolio = await queryOne(
      "SELECT id, user_id, type, mirror_paused, mirror_ratio, stop_loss_pct, take_profit_pct FROM portfolios WHERE id = ? AND user_id = ? AND type = 'copier'",
      [portfolioId, req.user.id]
    );
    if (!portfolio) return res.status(404).json({ error: "Copier portfolio not found" });

    const { mirrorPaused, mirrorRatio, stopLossPct, takeProfitPct } = req.body || {};
    const sets = [];
    const vals = [];

    if (mirrorPaused !== undefined) {
      sets.push("mirror_paused = ?");
      vals.push(mirrorPaused ? 1 : 0);
    }
    if (mirrorRatio !== undefined) {
      const ratio = Number(mirrorRatio);
      if (!Number.isFinite(ratio) || ratio < 0.25 || ratio > 2.0) {
        return res.status(400).json({ error: "mirrorRatio must be between 0.25 and 2.0" });
      }
      sets.push("mirror_ratio = ?");
      vals.push(Number(ratio.toFixed(2)));
    }
    if (stopLossPct !== undefined) {
      if (stopLossPct === null || stopLossPct === "") {
        sets.push("stop_loss_pct = NULL");
      } else {
        const sl = Number(stopLossPct);
        if (!Number.isFinite(sl) || sl <= 0 || sl > 100) {
          return res.status(400).json({ error: "stopLossPct must be between 0 and 100" });
        }
        sets.push("stop_loss_pct = ?");
        vals.push(Number(sl.toFixed(2)));
      }
    }
    if (takeProfitPct !== undefined) {
      if (takeProfitPct === null || takeProfitPct === "") {
        sets.push("take_profit_pct = NULL");
      } else {
        const tp = Number(takeProfitPct);
        if (!Number.isFinite(tp) || tp <= 0 || tp > 10000) {
          return res.status(400).json({ error: "takeProfitPct must be a positive percentage" });
        }
        sets.push("take_profit_pct = ?");
        vals.push(Number(tp.toFixed(2)));
      }
    }

    if (sets.length === 0) {
      return res.status(400).json({ error: "No mirror settings provided to update" });
    }

    sets.push("updated_at = datetime('now')");
    vals.push(portfolioId, req.user.id);
    await execute(`UPDATE portfolios SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`, vals);

    const updated = await queryOne(
      "SELECT id, mirror_paused, mirror_ratio, stop_loss_pct, take_profit_pct FROM portfolios WHERE id = ?",
      [portfolioId]
    );
    res.json({
      message: "Mirror settings updated",
      portfolioId: updated.id,
      mirrorPaused: Boolean(updated.mirror_paused),
      mirrorRatio: Number(updated.mirror_ratio ?? 1.0),
      stopLossPct: updated.stop_loss_pct != null ? Number(updated.stop_loss_pct) : null,
      takeProfitPct: updated.take_profit_pct != null ? Number(updated.take_profit_pct) : null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/:id/subscribe", requireKycVerified, async (req, res) => {
  const userId = req.user.id;
  const strategyId = parseInt(req.params.id, 10);

  try {
    const referenceId = generateReferenceId();
    const outcome = await withTransaction(async tx => {
      const strategy = await tx.queryOne(
        "SELECT id, name, fee, fee_cents, status FROM strategies WHERE id = ?",
        [strategyId]
      );
      if (!strategy) return { error: "Strategy not found", status: 404 };
      if (strategy.status !== "active") {
        return { error: "This strategy isn't accepting new subscribers right now", status: 400 };
      }

      const existing = await tx.queryOne(
        "SELECT id FROM portfolios WHERE user_id = ? AND type = 'copier' AND strategy_id = ?",
        [userId, strategyId]
      );
      if (existing) return { error: "You're already connected to this strategy", status: 409 };

      const deduction = await tx.execute(
        "UPDATE users SET cash_balance_cents = cash_balance_cents - ?, updated_at = datetime('now') WHERE id = ? AND cash_balance_cents >= ?",
        [strategy.fee_cents, userId, strategy.fee_cents]
      );
      if (deduction.rowsAffected === 0) return { error: "Insufficient balance", status: 400 };

      const created = await tx.execute(
        "INSERT INTO portfolios (user_id, type, strategy_id, cash_balance, cash_balance_cents) VALUES (?, 'copier', ?, ?, ?)",
        [userId, strategyId, strategy.fee, strategy.fee_cents]
      );
      const portfolioId = created.lastInsertRowid;
      await tx.execute(
        `INSERT INTO internal_transfers (user_id, direction, portfolio_id, amount, amount_cents, reference_id, verification_status, status)
         VALUES (?, 'to_portfolio', ?, ?, ?, ?, 'not_required', 'completed')`,
        [userId, portfolioId, strategy.fee, strategy.fee_cents, referenceId]
      );
      await tx.execute(
        "INSERT INTO activity_log (user_id, type, label, amount, amount_cents) VALUES (?, 'transfer', ?, ?, ?)",
        [userId, `Connected to ${strategy.name} (${referenceId})`, strategy.fee, strategy.fee_cents]
      );
      const user = await tx.queryOne("SELECT cash_balance_cents FROM users WHERE id = ?", [userId]);
      return { portfolioId, cashBalance: dollarsFromCents(user.cash_balance_cents), strategyName: strategy.name };
    });
    if (outcome.error) return res.status(outcome.status).json({ error: outcome.error });
    res.status(201).json({
      message: `Connected to ${outcome.strategyName}`,
      portfolioId: outcome.portfolioId,
      referenceId,
      cashBalance: outcome.cashBalance,
    });
  } catch (err) {
    res.status(500).json({ error: "Something went wrong connecting to this strategy." });
  }
});

module.exports = router;
