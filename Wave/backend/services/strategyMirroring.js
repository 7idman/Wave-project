/**
 * Durable strategy-trade mirroring.
 *
 * The strategy trade and its subscriber jobs are committed together. Workers
 * claim jobs atomically, and the actual balance/holding change, mirror audit
 * row, activity entry, and job completion share one transaction. This makes a
 * restart safe at every boundary and allows multiple server instances.
 */

const { queryAll, queryOne, withTransaction } = require("../db");
const { runWithSchedulerLease } = require("./schedulerLease");
const { dollarsFromCents, roundMoneyToCents } = require("../utils/money");

const MAX_ATTEMPTS = 5;
const STALE_CLAIM_MINUTES = 5;
const DEFAULT_BATCH_SIZE = 50;

async function enqueueStrategyMirrorJobs(tx, { strategyId, tradeId, proportion }) {
  const subscribers = await tx.queryAll(
    "SELECT id, user_id FROM portfolios WHERE type = 'copier' AND strategy_id = ?",
    [strategyId]
  );

  let queued = 0;
  for (const subscriber of subscribers) {
    const inserted = await tx.execute(
      `INSERT OR IGNORE INTO strategy_mirror_jobs
         (strategy_trade_id, user_id, portfolio_id, proportion)
       VALUES (?, ?, ?, ?)`,
      [tradeId, subscriber.user_id, subscriber.id, proportion]
    );
    queued += inserted.rowsAffected;
  }
  return queued;
}

async function claimJob(jobId) {
  return withTransaction(async tx => {
    const claim = await tx.execute(
      `UPDATE strategy_mirror_jobs
       SET status = 'processing',
           attempt_count = attempt_count + 1,
           claimed_at = datetime('now'),
           updated_at = datetime('now'),
           last_error = NULL
       WHERE id = ?
         AND attempt_count < ?
         AND (
           status IN ('pending', 'retry')
           OR (status = 'processing' AND claimed_at <= datetime('now', ?))
         )`,
      [jobId, MAX_ATTEMPTS, `-${STALE_CLAIM_MINUTES} minutes`]
    );
    return claim.rowsAffected > 0;
  });
}

async function finishJob(tx, jobId, status, lastError = null) {
  await tx.execute(
    `UPDATE strategy_mirror_jobs
     SET status = ?, completed_at = datetime('now'), last_error = ?, updated_at = datetime('now')
     WHERE id = ? AND status = 'processing'`,
    [status, lastError, jobId]
  );
}

async function skipJobWithActivity(tx, job, reason, activityDetail = reason) {
  await finishJob(tx, job.id, "skipped", reason);
  await tx.execute(
    "INSERT INTO activity_log (user_id, type, label, amount) VALUES (?, 'strategy_mirror_skipped', ?, 0)",
    [job.user_id, `${job.strategy_name}: ${job.side} ${job.symbol} skipped — ${activityDetail}`]
  );
  return { jobId: job.id, portfolioId: job.portfolio_id, status: "skipped", reason };
}

async function applyClaimedJob(jobId) {
  return withTransaction(async tx => {
    const job = await tx.queryOne(
      `SELECT j.id, j.user_id, j.portfolio_id, j.proportion, j.status,
              t.id AS trade_id, t.strategy_id, t.symbol, t.side, t.price,
              s.name AS strategy_name,
              p.user_id AS portfolio_user_id, p.type AS portfolio_type,
              p.strategy_id AS portfolio_strategy_id,
              p.mirror_paused, p.mirror_ratio, p.stop_loss_pct, p.take_profit_pct
       FROM strategy_mirror_jobs j
       JOIN strategy_trades t ON t.id = j.strategy_trade_id
       JOIN strategies s ON s.id = t.strategy_id
       JOIN portfolios p ON p.id = j.portfolio_id
       WHERE j.id = ? AND j.status = 'processing'`,
      [jobId]
    );
    if (!job) return { jobId, status: "not_claimed" };

    const existingMirror = await tx.queryOne(
      "SELECT mirrored_amount, mirrored_price FROM strategy_trade_mirrors WHERE strategy_trade_id = ? AND portfolio_id = ?",
      [job.trade_id, job.portfolio_id]
    );
    if (existingMirror) {
      await finishJob(tx, jobId, "completed");
      return {
        jobId,
        portfolioId: job.portfolio_id,
        status: "completed",
        mirroredQty: existingMirror.mirrored_amount,
        mirroredDollar: existingMirror.mirrored_amount * existingMirror.mirrored_price,
        recovered: true,
      };
    }

    if (
      job.portfolio_type !== "copier"
      || job.portfolio_strategy_id !== job.strategy_id
      || job.portfolio_user_id !== job.user_id
    ) {
      const reason = "Subscriber portfolio no longer matches this strategy";
      await finishJob(tx, jobId, "skipped", reason);
      return { jobId, portfolioId: job.portfolio_id, status: "skipped", reason };
    }

    if (Number(job.mirror_paused) === 1) {
      return skipJobWithActivity(tx, job, "Copying paused by subscriber");
    }

    const value = await tx.queryOne(
      `SELECT p.cash_balance_cents AS cash_balance_cents,
              COALESCE(SUM(ph.amount * pc.price), 0) AS holdings_value
       FROM portfolios p
       LEFT JOIN portfolio_holdings ph ON ph.portfolio_id = p.id
       LEFT JOIN price_cache pc ON pc.symbol = ph.symbol
       WHERE p.id = ?
       GROUP BY p.id, p.cash_balance_cents`,
      [job.portfolio_id]
    );
    const totalValue = dollarsFromCents(Number(value?.cash_balance_cents || 0)) + Number(value?.holdings_value || 0);
    const price = Number(job.price);
    const rawRatio = Number(job.mirror_ratio);
    const mirrorRatio = Number.isFinite(rawRatio) && rawRatio > 0
      ? Math.min(2.0, Math.max(0.25, rawRatio))
      : 1.0;
    const proportion = Number(job.proportion) * mirrorRatio;
    if (!Number.isFinite(totalValue) || totalValue <= 0 || !Number.isFinite(price) || price <= 0 || !Number.isFinite(proportion) || proportion <= 0) {
      return skipJobWithActivity(tx, job, "Portfolio value or mirror sizing is unavailable");
    }

    const mirroredCents = roundMoneyToCents(totalValue * proportion);
    const mirroredDollar = dollarsFromCents(mirroredCents);
    let appliedQty = Number((mirroredDollar / price).toFixed(8));
    let appliedDollar = mirroredDollar;
    if (mirroredDollar <= 0 || appliedQty <= 0) {
      const reason = "Mirror amount rounds to zero";
      await finishJob(tx, jobId, "skipped", reason);
      return { jobId, portfolioId: job.portfolio_id, status: "skipped", reason };
    }

    if (job.side === "buy") {
      const deduction = await tx.execute(
        "UPDATE portfolios SET cash_balance_cents = cash_balance_cents - ?, updated_at = datetime('now') WHERE id = ? AND cash_balance_cents >= ?",
        [mirroredCents, job.portfolio_id, mirroredCents]
      );
      if (deduction.rowsAffected === 0) {
        return skipJobWithActivity(tx, job, "Insufficient cash", "insufficient cash in copier account");
      }
      await tx.execute(
        `INSERT INTO portfolio_holdings (portfolio_id, symbol, amount, updated_at)
         VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(portfolio_id, symbol) DO UPDATE
         SET amount = amount + excluded.amount, updated_at = excluded.updated_at`,
        [job.portfolio_id, job.symbol, appliedQty]
      );
    } else {
      const holdingRow = await tx.queryOne(
        "SELECT amount FROM portfolio_holdings WHERE portfolio_id = ? AND symbol = ?",
        [job.portfolio_id, job.symbol]
      );
      const availableQty = Number(holdingRow?.amount || 0);
      if (!Number.isFinite(availableQty) || availableQty <= 0) {
        return skipJobWithActivity(tx, job, "Insufficient holdings", `insufficient ${job.symbol} holdings`);
      }
      appliedQty = Math.min(appliedQty, availableQty);
      const sellCents = roundMoneyToCents(appliedQty * price);
      appliedDollar = dollarsFromCents(sellCents);
      if (appliedQty <= 0 || sellCents <= 0) {
        const reason = "Mirror amount rounds to zero";
        await finishJob(tx, jobId, "skipped", reason);
        return { jobId, portfolioId: job.portfolio_id, status: "skipped", reason };
      }
      const deduction = await tx.execute(
        "UPDATE portfolio_holdings SET amount = amount - ?, updated_at = datetime('now') WHERE portfolio_id = ? AND symbol = ? AND amount >= ?",
        [appliedQty, job.portfolio_id, job.symbol, appliedQty]
      );
      if (deduction.rowsAffected === 0) {
        return skipJobWithActivity(tx, job, "Insufficient holdings", `insufficient ${job.symbol} holdings`);
      }
      await tx.execute(
        "UPDATE portfolios SET cash_balance_cents = cash_balance_cents + ?, updated_at = datetime('now') WHERE id = ?",
        [sellCents, job.portfolio_id]
      );
    }

    await tx.execute(
      `INSERT INTO strategy_trade_mirrors
         (strategy_trade_id, user_id, portfolio_id, mirrored_amount, mirrored_price)
       VALUES (?, ?, ?, ?, ?)`,
      [job.trade_id, job.user_id, job.portfolio_id, appliedQty, price]
    );
    await tx.execute(
      "INSERT INTO activity_log (user_id, type, label, amount) VALUES (?, 'strategy_mirror', ?, 0)",
      [job.user_id, `${job.strategy_name}: ${job.side === "buy" ? "bought" : "sold"} ${job.symbol} mirrored into your copier account`]
    );
    await finishJob(tx, jobId, "completed");
    return { jobId, portfolioId: job.portfolio_id, status: "completed", mirroredDollar: appliedDollar, mirroredQty: appliedQty };
  });
}

async function recordJobFailure(jobId, error) {
  const message = String(error?.message || error || "Unknown mirror error").slice(0, 500);
  return withTransaction(async tx => {
    const job = await tx.queryOne(
      "SELECT attempt_count, status FROM strategy_mirror_jobs WHERE id = ?",
      [jobId]
    );
    if (!job) return "missing";
    if (job.status !== "processing") return job.status;
    const status = job.attempt_count >= MAX_ATTEMPTS ? "failed" : "retry";
    await tx.execute(
      `UPDATE strategy_mirror_jobs
       SET status = ?, last_error = ?, claimed_at = NULL, updated_at = datetime('now')
       WHERE id = ? AND status = 'processing'`,
      [status, message, jobId]
    );
    return status;
  });
}

async function processJob(jobId) {
  if (!await claimJob(jobId)) return { jobId, status: "not_claimed" };
  try {
    return await applyClaimedJob(jobId);
  } catch (error) {
    const status = await recordJobFailure(jobId, error);
    console.error(`Strategy mirror job ${jobId} failed:`, error.message);
    return { jobId, status, reason: error.message };
  }
}

async function findRunnableJobs({ tradeId = null, limit = DEFAULT_BATCH_SIZE } = {}) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || DEFAULT_BATCH_SIZE, 200));
  const params = [MAX_ATTEMPTS, `-${STALE_CLAIM_MINUTES} minutes`];
  let tradeFilter = "";
  if (tradeId != null) {
    tradeFilter = "AND strategy_trade_id = ?";
    params.push(tradeId);
  }
  params.push(safeLimit);
  return queryAll(
    `SELECT id
     FROM strategy_mirror_jobs
     WHERE attempt_count < ?
       AND (
         status IN ('pending', 'retry')
         OR (status = 'processing' AND claimed_at <= datetime('now', ?))
       )
       ${tradeFilter}
     ORDER BY id
     LIMIT ?`,
    params
  );
}

async function markExhaustedJobs() {
  const exhausted = await queryOne(
    `SELECT id FROM strategy_mirror_jobs
     WHERE attempt_count >= ?
       AND (
         status IN ('pending', 'retry')
         OR (status = 'processing' AND claimed_at <= datetime('now', ?))
       )
     LIMIT 1`,
    [MAX_ATTEMPTS, `-${STALE_CLAIM_MINUTES} minutes`]
  );
  if (!exhausted) return { rowsAffected: 0 };
  return withTransaction(async tx => tx.execute(
    `UPDATE strategy_mirror_jobs
     SET status = 'failed',
         last_error = COALESCE(last_error, 'Maximum retry attempts reached'),
         updated_at = datetime('now')
     WHERE attempt_count >= ?
       AND (
         status IN ('pending', 'retry')
         OR (status = 'processing' AND claimed_at <= datetime('now', ?))
       )`,
    [MAX_ATTEMPTS, `-${STALE_CLAIM_MINUTES} minutes`]
  ));
}

async function evaluateCopierRiskGuards() {
  const candidates = await queryAll(
    `SELECT p.id AS portfolio_id, p.user_id, p.stop_loss_pct, p.take_profit_pct, s.name AS strategy_name
     FROM portfolios p
     JOIN strategies s ON s.id = p.strategy_id
     WHERE p.type = 'copier'
       AND COALESCE(p.mirror_paused, 0) = 0
       AND (p.stop_loss_pct IS NOT NULL OR p.take_profit_pct IS NOT NULL)`
  );

  const triggered = [];
  for (const row of candidates) {
    const outcome = await withTransaction(async tx => {
      const portfolio = await tx.queryOne(
        "SELECT id, user_id, cash_balance_cents, mirror_paused, stop_loss_pct, take_profit_pct FROM portfolios WHERE id = ? AND type = 'copier' AND COALESCE(mirror_paused, 0) = 0",
        [row.portfolio_id]
      );
      if (!portfolio) return null;

      const contributedRow = await tx.queryOne(
        `SELECT COALESCE(SUM(
           CASE
             WHEN direction = 'to_portfolio' THEN amount_cents
             WHEN direction = 'from_portfolio' THEN -amount_cents
             ELSE 0
           END
         ), 0) AS total
         FROM internal_transfers
         WHERE portfolio_id = ? AND status = 'completed'`,
        [portfolio.id]
      );
      const contributedCents = Number(contributedRow?.total || 0);
      if (contributedCents <= 0) return null;

      const holdings = await tx.queryAll(
        `SELECT ph.symbol, ph.amount, pc.price
         FROM portfolio_holdings ph
         LEFT JOIN price_cache pc ON pc.symbol = ph.symbol
         WHERE ph.portfolio_id = ? AND ph.amount > 0`,
        [portfolio.id]
      );
      let holdingsCents = 0;
      for (const h of holdings) {
        const price = Number(h.price || 0);
        if (!Number.isFinite(price) || price <= 0) return null; // never trigger SL/TP on stale/zero prices
        holdingsCents += roundMoneyToCents(Number(h.amount) * price);
      }

      const totalValueCents = Number(portfolio.cash_balance_cents || 0) + holdingsCents;
      const pnlPct = ((totalValueCents - contributedCents) / contributedCents) * 100;
      const sl = portfolio.stop_loss_pct != null ? Number(portfolio.stop_loss_pct) : null;
      const tp = portfolio.take_profit_pct != null ? Number(portfolio.take_profit_pct) : null;

      let trigger = null;
      if (sl != null && sl > 0 && pnlPct <= -sl) trigger = "stop_loss";
      else if (tp != null && tp > 0 && pnlPct >= tp) trigger = "take_profit";
      if (!trigger) return null;

      const paused = await tx.execute(
        "UPDATE portfolios SET mirror_paused = 1, updated_at = datetime('now') WHERE id = ? AND COALESCE(mirror_paused, 0) = 0",
        [portfolio.id]
      );
      if (paused.rowsAffected === 0) return null;

      let realizedCents = 0;
      for (const h of holdings) {
        const qty = Number(h.amount);
        const price = Number(h.price);
        const proceedsCents = roundMoneyToCents(qty * price);
        realizedCents += proceedsCents;
        await tx.execute(
          "UPDATE portfolio_holdings SET amount = 0, updated_at = datetime('now') WHERE portfolio_id = ? AND symbol = ?",
          [portfolio.id, h.symbol]
        );
      }
      if (realizedCents > 0) {
        await tx.execute(
          "UPDATE portfolios SET cash_balance_cents = cash_balance_cents + ?, updated_at = datetime('now') WHERE id = ?",
          [realizedCents, portfolio.id]
        );
      }

      const formattedPct = `${pnlPct >= 0 ? "+" : ""}${pnlPct.toFixed(2)}%`;
      const label = trigger === "stop_loss"
        ? `${row.strategy_name}: Stop-loss triggered (${formattedPct}) — positions moved to cash and copying paused.`
        : `${row.strategy_name}: Take-profit triggered (${formattedPct}) — gains moved to cash and copying paused.`;
      await tx.execute(
        "INSERT INTO activity_log (user_id, type, label, amount, amount_cents) VALUES (?, ?, ?, ?, ?)",
        [portfolio.user_id, `copier_${trigger}`, label, dollarsFromCents(realizedCents), realizedCents]
      );
      return {
        portfolioId: portfolio.id,
        trigger,
        pnlPct: Number(pnlPct.toFixed(2)),
        realizedUsd: dollarsFromCents(realizedCents),
      };
    });
    if (outcome) triggered.push(outcome);
  }
  return triggered;
}

async function drainJobs(options = {}) {
  await markExhaustedJobs();
  const jobs = await findRunnableJobs(options);
  const results = [];
  for (const job of jobs) results.push(await processJob(job.id));
  if (options.tradeId == null) {
    try {
      await evaluateCopierRiskGuards();
    } catch (error) {
      console.error("Copier stop-loss/take-profit evaluation failed:", error.message);
    }
  }
  return results;
}

let scheduledDrain = null;
let scheduledRecovery = null;
async function processPendingStrategyMirrorJobs(options = {}) {
  if (scheduledDrain) return scheduledDrain;
  scheduledDrain = drainJobs(options);
  try {
    return await scheduledDrain;
  } finally {
    scheduledDrain = null;
  }
}

async function getTradeJobResults(tradeId) {
  const rows = await queryAll(
    `SELECT j.id AS job_id, j.portfolio_id, j.status, j.last_error,
            m.mirrored_amount, m.mirrored_price
     FROM strategy_mirror_jobs j
     LEFT JOIN strategy_trade_mirrors m
       ON m.strategy_trade_id = j.strategy_trade_id
      AND m.portfolio_id = j.portfolio_id
     WHERE j.strategy_trade_id = ?
     ORDER BY j.id`,
    [tradeId]
  );
  return rows.map(row => ({
    jobId: row.job_id,
    portfolioId: row.portfolio_id,
    status: row.status,
    ...(row.last_error ? { reason: row.last_error } : {}),
    ...(row.mirrored_amount != null ? {
      mirroredQty: row.mirrored_amount,
      mirroredDollar: row.mirrored_amount * row.mirrored_price,
    } : {}),
  }));
}

async function processStrategyMirrorJobsForTrade(tradeId) {
  await drainJobs({ tradeId, limit: 200 });
  return getTradeJobResults(tradeId);
}

async function retryStrategyMirrorJob(jobId) {
  const result = await withTransaction(async tx => tx.execute(
    `UPDATE strategy_mirror_jobs
     SET status = 'pending', attempt_count = 0, claimed_at = NULL,
         completed_at = NULL, last_error = NULL, updated_at = datetime('now')
     WHERE id = ? AND status IN ('failed', 'skipped')`,
    [jobId]
  ));
  return result.rowsAffected > 0;
}

async function listStrategyMirrorJobs({ status = null, limit = 100 } = {}) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 100, 200));
  const params = [];
  const where = status ? "WHERE j.status = ?" : "";
  if (status) params.push(status);
  params.push(safeLimit);
  return queryAll(
    `SELECT j.id, j.strategy_trade_id, j.user_id, j.portfolio_id, j.status,
            j.attempt_count, j.last_error, j.created_at, j.updated_at,
            t.symbol, t.side, s.name AS strategy_name
     FROM strategy_mirror_jobs j
     JOIN strategy_trades t ON t.id = j.strategy_trade_id
     JOIN strategies s ON s.id = t.strategy_id
     ${where}
     ORDER BY j.id DESC
     LIMIT ?`,
    params
  );
}

function startStrategyMirrorSchedule(intervalMs = 30 * 1000) {
  const run = () => {
    if (scheduledRecovery) return scheduledRecovery;
    scheduledRecovery = runWithSchedulerLease(
      "strategy-mirror-recovery",
      intervalMs,
      processPendingStrategyMirrorJobs
    ).finally(() => { scheduledRecovery = null; });
    return scheduledRecovery;
  };
  run().catch(error => console.error("Strategy mirror recovery failed:", error.message));
  const handle = setInterval(() => {
    run().catch(error => console.error("Strategy mirror recovery failed:", error.message));
  }, intervalMs);
  return handle;
}

async function waitForStrategyMirrorIdle() {
  while (scheduledRecovery || scheduledDrain) {
    await Promise.allSettled([scheduledRecovery, scheduledDrain].filter(Boolean));
  }
}

module.exports = {
  enqueueStrategyMirrorJobs,
  processPendingStrategyMirrorJobs,
  processStrategyMirrorJobsForTrade,
  retryStrategyMirrorJob,
  listStrategyMirrorJobs,
  evaluateCopierRiskGuards,
  startStrategyMirrorSchedule,
  waitForStrategyMirrorIdle,
};
