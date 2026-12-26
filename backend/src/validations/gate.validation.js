const Joi = require('joi');
const { RELAY_HOST_RE } = require('../utils/relay');

const relaySchema = Joi.string()
  .trim()
  .max(100)
  .pattern(RELAY_HOST_RE)
  .allow(null, '');

const streamSchema = Joi.string()
  .trim()
  .max(500)
  .uri({ scheme: ['rtsp', 'rtsps', 'http', 'https'] })
  .allow(null, '');
const machineSchema = Joi.string().uuid().allow(null);

const directionSchema = Joi.array()
  .items(Joi.string().valid('In', 'Out'))
  .unique()
  .min(1);

const createGate = {
  body: Joi.object({
    gateName: Joi.string().trim().min(1).max(50).required(),
    gateCode: Joi.string().trim().min(1).max(50).required(),
    direction: directionSchema.required(),
    relayEntryId: relaySchema,
    relayExitId: relaySchema,
    cameraStreamUrl: streamSchema,
    machineId: machineSchema,
  }),
};

const getGates = {
  query: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
  }),
};

const gateId = {
  params: Joi.object({
    id: Joi.string().uuid().required(),
  }),
};

const updateGate = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({
    gateName: Joi.string().trim().min(1).max(50),
    gateCode: Joi.string().trim().min(1).max(50),
    direction: directionSchema,
    isActive: Joi.boolean(),
    relayEntryId: relaySchema,
    relayExitId: relaySchema,
    cameraStreamUrl: streamSchema,
    machineId: machineSchema,
  }).min(1),
};

const disableGate = {
  params: Joi.object({
    id: Joi.string().uuid().required(),
  }),
  body: Joi.object({
    isActive: Joi.boolean().required(),
  }),
};

const toggleGate = {
  params: Joi.object({
    id: Joi.string().uuid().required(),
  }),
  body: Joi.object({
    isActive: Joi.boolean().required(),
    reason: Joi.string().trim().min(5).max(255).required(),
  }),
};

const testOpen = {
  body: Joi.object({
    relayHost: Joi.string().trim().max(100).pattern(RELAY_HOST_RE).required(),
    direction: Joi.string().valid('ENTRY', 'EXIT').required(),
  }),
};

module.exports = {
  testOpen,
  createGate,
  getGates,
  gateId,
  updateGate,
  disableGate,
  toggleGate,
};
