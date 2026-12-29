/**
 * routes/transactions.js
 * GET /api/transactions      — Paginated transaction history
 * GET /api/transactions/:id  — Single transaction detail
 */

const router = require("express").Router();
const { queryOne, queryAll } = require("../db");

router.get("/", async (req, res) => {
  try {
    const userId = req.user.id;
    const rawLimit  = parseInt(req.query.limit, 10);
    const rawOffset = parseInt(req.query.offset, 10);
    const limit  = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 50, 1), 200);
    const offset = Math.max(Number.isFinite(rawOffset) ? rawOffset : 0, 0);
    const symbol = typeof req.query.symbol === "string" ? req.query.symbol.trim().toUpperCase() : "";
    const type   = typeof req.query.type === "string" ? req.query.type.trim().toLowerCase() : "";

    let where = "WHERE user_id = ?";
    const filterArgs = [userId];
    if (symbol) { where += " AND symbol = ?"; filterArgs.push(symbol); }
    if (type)   { where += " AND type = ?";   filterArgs.push(type);   }

    const txs      = await queryAll(`SELECT * FROM transactions ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...filterArgs, limit, offset]);
    const countRow = await queryOne(`SELECT COUNT(*) as c FROM transactions ${where}`, filterArgs);

    res.json({ transactions: txs, total: Number(countRow.c), limit, offset });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const tx = await queryOne(
      "SELECT * FROM transactions WHERE id = ? AND user_id = ?",
      [req.params.id, req.user.id]
    );
    if (!tx) return res.status(404).json({ error: "Transaction not found" });
    res.json(tx);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
