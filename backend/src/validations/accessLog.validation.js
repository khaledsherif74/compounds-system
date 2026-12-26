const Joi = require('joi');

exports.createAccessLog = {
  body: Joi.object({
    vehicleId: Joi.string().uuid().allow(null),
    plateNumber: Joi.string().required(),
    action: Joi.string().valid('ENTRY', 'EXIT', 'DENIED').required(),
    direction: Joi.string().valid('GATE_IN', 'GATE_OUT').required(),
    reason: Joi.string().max(255).allow(null, ''),
    confidence: Joi.number().min(0).max(1).allow(null),
    color: Joi.string().max(50).allow(null, ''),
    imagePath: Joi.string().max(500).allow(null, ''),
    gate: Joi.string().max(100).allow(null, ''),
  }),
};

exports.listAccessLogs = {
  query: Joi.object({
    vehicleId: Joi.string().uuid(),
    ownerId: Joi.string().uuid(),
    action: Joi.string().valid('ENTRY', 'EXIT', 'DENIED'),
    direction: Joi.string().valid('GATE_IN', 'GATE_OUT'),
    gateId: Joi.string().uuid(),
    from: Joi.date().iso(),
    to: Joi.date().iso(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(500).default(20),
  }),
};

exports.myAccessLogs = {
  query: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
  }),
};
