'use strict';

const { pool } = require('../config/database');

/** Pause lengths a user can choose, in days. */
const CALM_DAYS = [1, 3, 7, 30];

/** Budget currencies, with the smallest budget that makes sense in each. */
const CURRENCIES = { XOF: { minBudget: 100 }, USD: { minBudget: 1 } };

// The month is the calendar month in UTC, which is Côte d'Ivoire time (GMT).
const MONTH_START = "date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'";

/**
 * Budget, what was noted as spent this month, and any running pause.
 * Returns null when the user does not exist.
 */
async function summary(userId) {
  const { rows } = await pool.query(
    `SELECT u.monthly_budget AS budget, u.budget_currency AS currency,
            CASE WHEN u.calm_until > now() THEN u.calm_until END AS calm_until,
            COALESCE((SELECT SUM(amount) FROM budget_spend s
                       WHERE s.user_id = u.id AND s.currency = u.budget_currency
                         AND s.created_at >= ${MONTH_START}), 0)::int AS spent
       FROM users u WHERE u.id = $1`,
    [userId]
  );
  if (rows.length === 0) return null;
  const { budget, currency, spent, calm_until: calmUntil } = rows[0];
  const entries = await pool.query(
    `SELECT id, amount, currency, note, created_at FROM budget_spend
      WHERE user_id = $1 AND currency = $2 AND created_at >= ${MONTH_START}
      ORDER BY created_at DESC LIMIT 30`,
    [userId, currency]
  );
  return {
    monthlyBudget: budget,
    currency,
    spentThisMonth: spent,
    // Share of the budget used, for the 80 % / 100 % reminders.
    usedRatio: budget ? Math.round((spent / budget) * 100) / 100 : null,
    calmUntil,
    entries: entries.rows,
  };
}

/** Set or clear (null) the monthly budget. */
async function setBudget(userId, amount, currency) {
  if (currency) {
    await pool.query('UPDATE users SET monthly_budget = $2, budget_currency = $3 WHERE id = $1', [userId, amount, currency]);
  } else {
    await pool.query('UPDATE users SET monthly_budget = $2 WHERE id = $1', [userId, amount]);
  }
}

/** Note an amount, in the currency of the user's budget. */
async function addSpend(userId, amount, note) {
  await pool.query(
    `INSERT INTO budget_spend (user_id, amount, note, currency)
     SELECT $1, $2, $3, budget_currency FROM users WHERE id = $1`,
    [userId, amount, note || null]
  );
}

/** Remove a mistaken entry; only this month's, only the user's own. */
async function deleteSpend(userId, id) {
  const { rowCount } = await pool.query(
    `DELETE FROM budget_spend WHERE id = $1 AND user_id = $2 AND created_at >= ${MONTH_START}`,
    [id, userId]
  );
  return rowCount > 0;
}

/**
 * Start or extend a pause. It never shortens one already running: the end is
 * the later of the current end and now + days. Returns the new end.
 */
async function startCalm(userId, days) {
  if (!CALM_DAYS.includes(days)) throw new Error('invalid_days');
  const { rows } = await pool.query(
    `UPDATE users
        SET calm_until = GREATEST(COALESCE(calm_until, now()), now() + make_interval(days => $2))
      WHERE id = $1
      RETURNING calm_until`,
    [userId, days]
  );
  return rows[0] ? rows[0].calm_until : null;
}

module.exports = { CALM_DAYS, CURRENCIES, summary, setBudget, addSpend, deleteSpend, startCalm };
