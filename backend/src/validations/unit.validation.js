const Joi = require('joi');

const createUnit = {
  body: Joi.object({
    unitCode: Joi.string().trim().min(1).max(50).required(),
    building: Joi.string().max(50).allow(null, ''),
    floor: Joi.string().max(50).allow(null, ''),
  }),
};

const getUnits = {
  query: Joi.object({
    isOccupied: Joi.boolean(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
  }),
};

const unitId = {
  params: Joi.object({
    id: Joi.string().uuid().required(),
  }),
};

const updateUnit = {
  params: Joi.object({
    id: Joi.string().uuid().required(),
  }),
  body: Joi.object({
    unitCode: Joi.string().trim().min(1).max(50),
    building: Joi.string().max(50).allow(null, ''),
    floor: Joi.string().max(50).allow(null, ''),
  }).min(1),
};

module.exports = { createUnit, getUnits, unitId, updateUnit };
