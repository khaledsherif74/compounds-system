const Joi = require('joi');

const gateCode = Joi.string().trim().max(50).allow(null, '');
const pct = Joi.number().min(0).max(100).allow(null);

const heartbeat = {
  body: Joi.object({
    version: Joi.string().trim().max(50).allow(null, ''),
    cpuTemp: Joi.number().min(-50).max(150).allow(null),
    ramPct: pct,
    diskFreePct: pct,
    uptimeSeconds: Joi.number().integer().min(0).allow(null),
    cameras: Joi.array()
      .max(32)
      .items(
        Joi.object({
          key: Joi.string().trim().min(1).max(100).required(),
          name: Joi.string().trim().min(1).max(100).required(),
          gateCode,
          streaming: Joi.boolean().default(false),
          fps: Joi.number().min(0).max(240).allow(null),
          lastPlateAt: Joi.date().iso().allow(null),
          avgReadMs: Joi.number().integer().min(0).max(600000).allow(null),
          lowConfidencePct: pct,
        }),
      )
      .unique('key')
      .default([]),
  }),
};

const reportError = {
  body: Joi.object({
    level: Joi.string().valid('CRITICAL', 'WARNING').required(),
    kind: Joi.string()
      .pattern(/^[A-Z0-9_]{2,50}$/)
      .required()
      .messages({ 'string.pattern.base': '"kind" must be 2-50 capital letters, digits or _' }),
    message: Joi.string().trim().min(1).max(1000).required(),
    gateCode,
  }),
};

const createMachine = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({
    name: Joi.string().trim().min(2).max(100).required(),
    deviceType: Joi.string().trim().max(50).allow(null, ''),
  }),
};

const siteHealth = { params: Joi.object({ id: Joi.string().uuid().required() }) };

module.exports = { heartbeat, reportError, createMachine, siteHealth };
