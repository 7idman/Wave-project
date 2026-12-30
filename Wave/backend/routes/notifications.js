/**
 * routes/notifications.js
 * User notifications feed (global updates + personal notifications), deletion,
 * activity log cleanup, and browser push subscriptions.
 */

const router = require("express").Router();
const { queryAll, queryOne, execute } = require("../db");
const { configured } = require("../services/push");

router.get("/updates", async (req, res) => {
  try {
    const rows = await queryAll(
      `SELECT su.id, su.title, su.body, su.target_user_id, su.created_at
       FROM site_updates su
       WHERE (su.target_user_id IS NULL OR su.target_user_id = ?)
         AND NOT EXISTS (
           SELECT 1 FROM user_dismissed_updates d
           WHERE d.user_id = ? AND d.update_id = su.id
         )
       ORDER BY su.created_at DESC, su.id DESC
       LIMIT 40`,
      [req.user.id, req.user.id]
    );
    res.json({ updates: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/updates/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid notification ID" });
    const row = await queryOne(
      "SELECT id, target_user_id FROM site_updates WHERE id = ? AND (target_user_id IS NULL OR target_user_id = ?)",
      [id, req.user.id]
    );
    if (!row) return res.status(404).json({ error: "Notification not found" });

    if (row.target_user_id === req.user.id) {
      await execute("DELETE FROM site_updates WHERE id = ? AND target_user_id = ?", [id, req.user.id]);
    } else {
      await execute(
        "INSERT INTO user_dismissed_updates (user_id, update_id) VALUES (?, ?) ON CONFLICT(user_id, update_id) DO NOTHING",
        [req.user.id, id]
      );
    }
    res.json({ message: "Notification deleted", id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/updates", async (req, res) => {
  try {
    await execute("DELETE FROM site_updates WHERE target_user_id = ?", [req.user.id]);
    await execute(
      `INSERT INTO user_dismissed_updates (user_id, update_id)
       SELECT ?, id FROM site_updates WHERE target_user_id IS NULL
       ON CONFLICT(user_id, update_id) DO NOTHING`,
      [req.user.id]
    );
    res.json({ message: "Notifications cleared" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/activity", async (req, res) => {
  try {
    const activities = await queryAll(
      `SELECT id, type, symbol AS label, total AS amount, created_at, 'transaction' AS source FROM transactions WHERE user_id = ?
       UNION ALL
       SELECT id, type, label, amount, created_at, 'activity' AS source FROM activity_log WHERE user_id = ?
       ORDER BY created_at DESC, id DESC LIMIT 30`,
      [req.user.id, req.user.id]
    );
    res.json({ activities });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/activity/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid activity ID" });
    const result = await execute("DELETE FROM activity_log WHERE id = ? AND user_id = ?", [id, req.user.id]);
    const deletedCount = Number(result?.rowsAffected ?? result?.changes ?? 0);
    if (!deletedCount) return res.status(404).json({ error: "Activity notification not found" });
    res.json({ message: "Activity notification deleted", id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/push/config", (req, res) => res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || "", enabled: configured() }));

router.post("/push/subscribe", async (req, res) => {
  try {
    if (!req.body?.endpoint) return res.status(400).json({ error: "Invalid push subscription" });
    await execute(
      "INSERT INTO push_subscriptions (user_id,endpoint,subscription_json) VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,subscription_json=excluded.subscription_json,updated_at=datetime('now')",
      [req.user.id, req.body.endpoint, JSON.stringify(req.body)]
    );
    res.status(201).json({ message: "Balance update notifications ON" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/push/subscribe", async (req, res) => {
  try {
    if (!req.body?.endpoint) return res.status(400).json({ error: "Invalid push subscription" });
    await execute("DELETE FROM push_subscriptions WHERE user_id=? AND endpoint=?", [req.user.id, req.body.endpoint]);
    res.json({ message: "Balance update notifications off" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
