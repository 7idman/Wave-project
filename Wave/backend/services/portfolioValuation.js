/**
 * services/portfolioValuation.js
 * Shared helper: what is a portfolio (copier/managed/strategy) worth right now?
 * Reused by the strategy trade-mirroring engine and by any endpoint that
 * needs to show a real copier/managed balance instead of a hardcoded number.
 */

const { queryOne, queryAll } = require("../db");
const { dollarsFromCents, roundMoneyToCents } = require("../utils/money");

async function valuePortfolios(portfolioIds) {
  const uniqueIds = Array.from(new Set(
    (portfolioIds || []).map(Number).filter(id => Number.isInteger(id) && id > 0)
  ));
  const results = new Map();
  if (!uniqueIds.length) return results;

  const placeholders = uniqueIds.map(() => "?").join(",");
  const [portfolios, holdingRows] = await Promise.all([
    queryAll(
      `SELECT id, cash_balance_cents FROM portfolios WHERE id IN (${placeholders})`,
      uniqueIds
    ),
    queryAll(
      `SELECT ph.portfolio_id, ph.symbol, ph.amount, COALESCE(pc.price, 0) AS price
       FROM portfolio_holdings ph
       LEFT JOIN price_cache pc ON pc.symbol = ph.symbol
       WHERE ph.portfolio_id IN (${placeholders}) AND ph.amount > 0`,
      uniqueIds
    ),
  ]);

  const holdingsByPortfolio = new Map();
  for (const h of holdingRows) {
    const pid = Number(h.portfolio_id);
    if (!holdingsByPortfolio.has(pid)) holdingsByPortfolio.set(pid, []);
    holdingsByPortfolio.get(pid).push(h);
  }

  for (const p of portfolios) {
    const pid = Number(p.id);
    const holdings = holdingsByPortfolio.get(pid) || [];
    let holdingsValue = 0;
    const priced = holdings.map(h => {
      const price = Number(h.price || 0);
      const value = dollarsFromCents(roundMoneyToCents(h.amount * price));
      holdingsValue += value;
      return { symbol: h.symbol, amount: h.amount, price, value };
    });
    const cashBalance = dollarsFromCents(p.cash_balance_cents);
    results.set(pid, {
      portfolioId: pid,
      cashBalance,
      holdingsValue,
      totalValue: cashBalance + holdingsValue,
      holdings: priced,
    });
  }

  return results;
}

async function valuePortfolio(portfolioId) {
  const pid = Number(portfolioId);
  if (!Number.isInteger(pid) || pid <= 0) return null;
  const map = await valuePortfolios([pid]);
  return map.get(pid) || null;
}

module.exports = { valuePortfolio, valuePortfolios };
