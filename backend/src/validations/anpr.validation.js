const Joi = require('joi');

const detectPlate = {
  body: Joi.object({
    plate: Joi.string().required(),
    confidence: Joi.number().min(0).max(1).allow(null),
    gate: Joi.string().allow(null, ''),
    direction: Joi.string().valid('entry', 'exit').default('entry'),
    color: Joi.string().allow(null, ''),
    imagePath: Joi.string().allow(null, ''),
    imageBase64: Joi.string().allow(null, ''),
    timestamp: Joi.date().iso().allow(null),
  }),
};

module.exports = { detectPlate };
