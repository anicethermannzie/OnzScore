'use strict';

const Joi = require('joi');
const wellbeing = require('../models/wellbeingModel');
const logger = require('../utils/logger');

const budgetSchema = Joi.object({
  // null clears the budget. Whole units: FCFA, or whole US dollars.
  amount: Joi.number().integer().min(1).max(10000000).allow(null).required(),
  currency: Joi.string().valid(...Object.keys(wellbeing.CURRENCIES)),
});
const spendSchema = Joi.object({
  amount: Joi.number().integer().min(1).max(10000000).required(),
  note: Joi.string().trim().max(60).allow('', null),
});
const calmSchema = Joi.object({
  days: Joi.number().valid(...wellbeing.CALM_DAYS).required(),
});

function invalid(res, error) {
  return res.status(400).json({ error: error.details[0].message });
}

async function respond(req, res) {
  const s = await wellbeing.summary(req.user.id);
  if (!s) return res.status(404).json({ error: 'User not found' });
  return res.status(200).json(s);
}

/** GET /api/auth/wellbeing */
async function getWellbeing(req, res) {
  try {
    return await respond(req, res);
  } catch (err) {
    logger.error('Failed to load wellbeing settings', { error: err.message, userId: req.user.id });
    return res.status(500).json({ error: 'Could not load your budget settings' });
  }
}

/** PUT /api/auth/wellbeing/budget { amount | null } */
async function setBudget(req, res) {
  const { error, value } = budgetSchema.validate(req.body);
  if (error) return invalid(res, error);
  const min = value.currency ? wellbeing.CURRENCIES[value.currency].minBudget : 1;
  if (value.amount !== null && value.amount < min) {
    return res.status(400).json({ error: 'This budget is too small' });
  }
  try {
    await wellbeing.setBudget(req.user.id, value.amount, value.currency);
    return await respond(req, res);
  } catch (err) {
    logger.error('Failed to set budget', { error: err.message, userId: req.user.id });
    return res.status(500).json({ error: 'Could not save your budget' });
  }
}

/** POST /api/auth/wellbeing/spend { amount, note? } */
async function addSpend(req, res) {
  const { error, value } = spendSchema.validate(req.body);
  if (error) return invalid(res, error);
  try {
    await wellbeing.addSpend(req.user.id, value.amount, value.note);
    return await respond(req, res);
  } catch (err) {
    logger.error('Failed to add spend', { error: err.message, userId: req.user.id });
    return res.status(500).json({ error: 'Could not save this amount' });
  }
}

/** DELETE /api/auth/wellbeing/spend/:id */
async function deleteSpend(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid entry' });
  try {
    const removed = await wellbeing.deleteSpend(req.user.id, id);
    if (!removed) return res.status(404).json({ error: 'Entry not found' });
    return await respond(req, res);
  } catch (err) {
    logger.error('Failed to delete spend', { error: err.message, userId: req.user.id });
    return res.status(500).json({ error: 'Could not delete this amount' });
  }
}

/** POST /api/auth/wellbeing/calm { days: 1 | 3 | 7 | 30 } — extend only. */
async function startCalm(req, res) {
  const { error, value } = calmSchema.validate(req.body);
  if (error) return invalid(res, error);
  try {
    await wellbeing.startCalm(req.user.id, value.days);
    return await respond(req, res);
  } catch (err) {
    logger.error('Failed to start calm mode', { error: err.message, userId: req.user.id });
    return res.status(500).json({ error: 'Could not start the pause' });
  }
}

module.exports = { getWellbeing, setBudget, addSpend, deleteSpend, startCalm };
